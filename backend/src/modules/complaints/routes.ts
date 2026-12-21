import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { badRequest, notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { newId, randomCode } from '../../shared/ids';
import { paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import { getActiveMembership } from '../permissions';

const CATEGORIES = [
  'PAYMENT_NOT_RECOGNIZED',
  'DOUBLE_CHARGE',
  'PAYOUT_NOT_RECEIVED',
  'WRONG_AMOUNT',
  'WRONG_HEAD',
  'WRONG_TURN_ORDER',
  'GROUP_ACCESS',
  'OTHER',
] as const;

function serializeComplaint(row: any) {
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    groupId: row.group_id,
    paymentId: row.payment_id,
    payoutId: row.payout_id,
    category: row.category,
    description: row.description,
    status: row.status,
    resolution: row.resolution,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createComplaintsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/complaints',
    validate({ query: paginationQuerySchema.extend({ all: z.enum(['true', 'false']).optional() }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const paging = parsePagination(req.query as any);
      // `all=true` is reserved for ADMIN (future admin panel).
      const seeAll = (req.query as any).all === 'true' && auth.role === 'ADMIN';
      const where = seeAll ? '1 = 1' : 'user_id = $1';
      const params = seeAll ? [] : [auth.id];
      const total = await db.query<{ c: number }>(`SELECT count(*)::int AS c FROM complaints WHERE ${where}`, params);
      const rows = await db.query<any>(
        `SELECT * FROM complaints WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, paging.limit, paging.offset],
      );
      send(res, { complaints: rows.rows.map(serializeComplaint) }, 200, pageMeta(paging, total.rows[0]?.c ?? 0));
    }),
  );

  router.post(
    '/complaints',
    validate({
      body: z.object({
        category: z.enum(CATEGORIES),
        description: z.string().trim().min(10, 'Décris le problème (10 caractères minimum).').max(2000),
        groupId: uuidSchema.optional(),
        paymentId: uuidSchema.optional(),
        payoutId: uuidSchema.optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { category, description, groupId, paymentId, payoutId } = req.body;
      if (groupId) {
        const membership = await getActiveMembership(db, groupId, auth.id);
        if (!membership) throw badRequest('GROUP_NOT_ACCESSIBLE', 'Tu n’es pas membre de ce groupe.');
      }
      if (paymentId) {
        const payment = await db.query<{ user_id: string }>('SELECT user_id FROM payments WHERE id = $1', [paymentId]);
        if (payment.rows.length === 0) throw badRequest('PAYMENT_NOT_FOUND', 'Paiement introuvable.');
        if (payment.rows[0].user_id !== auth.id) throw badRequest('PAYMENT_NOT_YOURS', 'Ce paiement ne t’appartient pas.');
      }
      if (payoutId) {
        const payout = await db.query<{ beneficiary_user_id: string }>('SELECT beneficiary_user_id FROM payouts WHERE id = $1', [payoutId]);
        if (payout.rows.length === 0) throw badRequest('PAYOUT_NOT_FOUND', 'Versement introuvable.');
        if (payout.rows[0].beneficiary_user_id !== auth.id) throw badRequest('PAYOUT_NOT_YOURS', 'Ce versement ne t’appartient pas.');
      }
      const complaint = await db.tx(async (tx) => {
        const id = newId();
        const reference = `REC-${randomCode(6)}`;
        const row = await tx.query(
          `INSERT INTO complaints (id, reference, user_id, group_id, payment_id, payout_id, category, description, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'NEW') RETURNING *`,
          [id, reference, auth.id, groupId ?? null, paymentId ?? null, payoutId ?? null, category, description],
        );
        await tx.query(
          `INSERT INTO complaint_events (id, complaint_id, actor_id, status, note) VALUES ($1, $2, $3, 'NEW', $4)`,
          [newId(), id, auth.id, 'Réclamation créée.'],
        );
        return row.rows[0] as any;
      });
      send(res, { complaint: serializeComplaint(complaint) }, 201);
    }),
  );

  router.get(
    '/complaints/:complaintId',
    validate({ params: z.object({ complaintId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const row = await db.query<any>('SELECT * FROM complaints WHERE id = $1', [req.params.complaintId]);
      if (row.rows.length === 0) throw notFound('COMPLAINT_NOT_FOUND', 'Réclamation introuvable.');
      if (row.rows[0].user_id !== auth.id && auth.role !== 'ADMIN') {
        throw notFound('COMPLAINT_NOT_FOUND', 'Réclamation introuvable.');
      }
      const events = await db.query<any>(
        `SELECT ce.*, u.first_name AS actor_first_name FROM complaint_events ce LEFT JOIN users u ON u.id = ce.actor_id
         WHERE ce.complaint_id = $1 ORDER BY ce.created_at ASC`,
        [req.params.complaintId],
      );
      send(res, {
        complaint: serializeComplaint(row.rows[0]),
        events: events.rows.map((e: any) => ({
          id: e.id,
          status: e.status,
          note: e.note,
          actorFirstName: e.actor_first_name,
          createdAt: e.created_at,
        })),
      });
    }),
  );

  return router;
}

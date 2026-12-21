import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import type { RateLimiters } from '../../middleware/rate-limit';
import { validate } from '../../middleware/validate';
import { toDateString } from '../../shared/events';
import { forbidden, notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { operatorSchema, paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import { initiatePayment } from '../payments/service';
import { getCycleOr404 } from '../groups/service';
import { requireGroupMember } from '../permissions';

const contributionStatusFilter = z.enum(['TO_PAY', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'LATE', 'FAILED', 'CANCELLED']);

function serializeContribution(row: any) {
  return {
    id: row.id,
    cycleId: row.cycle_id,
    contributionPeriodId: row.contribution_period_id,
    periodNumber: row.period_number ?? null,
    headId: row.head_id,
    headNumber: row.head_number ?? null,
    userId: row.user_id,
    memberFirstName: row.member_first_name ?? null,
    memberLastName: row.member_last_name ?? null,
    groupId: row.group_id ?? null,
    groupName: row.group_name ?? null,
    cycleNumber: row.cycle_number ?? null,
    expectedAmount: Number(row.expected_amount),
    confirmedAmount: Number(row.confirmed_amount),
    remainingAmount: Math.max(0, Number(row.expected_amount) - Number(row.confirmed_amount)),
    currency: row.currency,
    status: row.status,
    dueDate: toDateString(row.due_date),
    paidAt: row.paid_at,
  };
}

export function createContributionsRouter(deps: AppDeps, requireAuth: RequestHandler, limiters: RateLimiters): Router {
  const { db, env, paymentProvider } = deps;
  const router = Router();
  router.use(requireAuth);

  // --- Contributions of a cycle (group members) ---
  router.get(
    '/cycles/:cycleId/contributions',
    validate({
      params: z.object({ cycleId: uuidSchema }),
      query: paginationQuerySchema.extend({
        status: contributionStatusFilter.optional(),
        periodNumber: z.coerce.number().int().min(1).optional(),
        userId: uuidSchema.optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const cycle = await getCycleOr404(db, req.params.cycleId);
      await requireGroupMember(db, cycle.group_id, auth.id);
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [cycle.id];
      let where = 'c.cycle_id = $1';
      if (q.status) {
        params.push(q.status);
        where += ` AND c.status = $${params.length}`;
      }
      if (q.periodNumber) {
        params.push(q.periodNumber);
        where += ` AND cp.period_number = $${params.length}`;
      }
      if (q.userId) {
        params.push(q.userId);
        where += ` AND c.user_id = $${params.length}`;
      }
      const total = await db.query<{ c: number }>(
        `SELECT count(*)::int AS c FROM contributions c JOIN contribution_periods cp ON cp.id = c.contribution_period_id WHERE ${where}`,
        params,
      );
      params.push(paging.limit, paging.offset);
      const rows = await db.query<any>(
        `SELECT c.*, cp.period_number, h.head_number, u.first_name AS member_first_name, u.last_name AS member_last_name
         FROM contributions c
         JOIN contribution_periods cp ON cp.id = c.contribution_period_id
         JOIN heads h ON h.id = c.head_id
         JOIN users u ON u.id = c.user_id
         WHERE ${where}
         ORDER BY cp.period_number ASC, u.first_name ASC, h.head_number ASC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(res, { contributions: rows.rows.map(serializeContribution) }, 200, pageMeta(paging, total.rows[0]?.c ?? 0));
    }),
  );

  // --- My contributions (all groups, all cycles) ---
  router.get(
    '/contributions/me',
    validate({
      query: paginationQuerySchema.extend({
        status: contributionStatusFilter.optional(),
        groupId: uuidSchema.optional(),
        cycleId: uuidSchema.optional(),
        unpaidOnly: z.enum(['true', 'false']).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [auth.id];
      let where = 'c.user_id = $1';
      if (q.status) {
        params.push(q.status);
        where += ` AND c.status = $${params.length}`;
      }
      if (q.groupId) {
        params.push(q.groupId);
        where += ` AND cy.group_id = $${params.length}`;
      }
      if (q.cycleId) {
        params.push(q.cycleId);
        where += ` AND c.cycle_id = $${params.length}`;
      }
      if (q.unpaidOnly === 'true') {
        where += ` AND c.status NOT IN ('PAID','CANCELLED')`;
      }
      const total = await db.query<{ c: number }>(
        `SELECT count(*)::int AS c FROM contributions c JOIN cycles cy ON cy.id = c.cycle_id WHERE ${where}`,
        params,
      );
      params.push(paging.limit, paging.offset);
      const rows = await db.query<any>(
        `SELECT c.*, cp.period_number, h.head_number, cy.group_id, g.name AS group_name, cy.cycle_number
         FROM contributions c
         JOIN contribution_periods cp ON cp.id = c.contribution_period_id
         JOIN cycles cy ON cy.id = c.cycle_id
         JOIN groups g ON g.id = cy.group_id
         JOIN heads h ON h.id = c.head_id
         WHERE ${where}
         ORDER BY c.due_date ASC, cp.period_number ASC, c.created_at ASC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(res, { contributions: rows.rows.map(serializeContribution) }, 200, pageMeta(paging, total.rows[0]?.c ?? 0));
    }),
  );

  // --- Single contribution detail (owner or member of the same group) ---
  router.get(
    '/contributions/:contributionId',
    validate({ params: z.object({ contributionId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const row = await db.query<any>(
        `SELECT c.*, cp.period_number, h.head_number, cy.group_id, g.name AS group_name, cy.cycle_number
         FROM contributions c
         JOIN contribution_periods cp ON cp.id = c.contribution_period_id
         JOIN cycles cy ON cy.id = c.cycle_id
         JOIN groups g ON g.id = cy.group_id
         JOIN heads h ON h.id = c.head_id
         WHERE c.id = $1`,
        [req.params.contributionId],
      );
      if (row.rows.length === 0) throw notFound('CONTRIBUTION_NOT_FOUND', 'Cotisation introuvable.');
      const contribution = row.rows[0];
      if (contribution.user_id !== auth.id) {
        await requireGroupMember(db, contribution.group_id, auth.id);
      }
      send(res, { contribution: serializeContribution(contribution) });
    }),
  );

  // --- Pay a contribution (creates a Mobile Money collection) ---
  router.post(
    '/contributions/:contributionId/pay',
    limiters.payments,
    validate({
      params: z.object({ contributionId: uuidSchema }),
      body: z.object({
        operator: operatorSchema,
        phone: z.string().min(6).max(25).optional(),
        methodId: uuidSchema.optional(),
        idempotencyKey: z.string().min(8).max(100).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const row = await db.query<{ user_id: string }>('SELECT user_id FROM contributions WHERE id = $1', [req.params.contributionId]);
      if (row.rows.length === 0) throw notFound('CONTRIBUTION_NOT_FOUND', 'Cotisation introuvable.');
      if (row.rows[0].user_id !== auth.id) throw forbidden('NOT_YOUR_CONTRIBUTION', 'Cette cotisation ne t’appartient pas.');
      const result = await initiatePayment(deps, auth.id, {
        contributionIds: [req.params.contributionId],
        operator: req.body.operator,
        phone: req.body.phone,
        methodId: req.body.methodId,
        idempotencyKey: req.body.idempotencyKey,
      });
      send(res, result, result.replayed ? 200 : 201);
    }),
  );

  return router;
}

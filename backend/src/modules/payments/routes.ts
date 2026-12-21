import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import type { RateLimiters } from '../../middleware/rate-limit';
import { validate } from '../../middleware/validate';
import { forbidden, notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { operatorSchema, paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import {
  getPaymentDetail,
  initiatePayment,
  listTransactions,
  processWebhook,
  quotePayment,
  verifyPayment,
} from './service';

const paymentIdParams = z.object({ paymentId: uuidSchema });

export function createPaymentsRouter(deps: AppDeps, requireAuth: RequestHandler, limiters: RateLimiters): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  // --- Fee quote (before any payment is created) ---
  router.post(
    '/payments/quote',
    validate({
      body: z.object({
        contributionIds: z.array(uuidSchema).min(1).max(50),
        operator: operatorSchema,
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const quote = await quotePayment(deps, auth.id, req.body);
      send(res, { quote });
    }),
  );

  // --- Initiate a collection payment ---
  router.post(
    '/payments/initiate',
    limiters.payments,
    validate({
      body: z.object({
        contributionIds: z.array(uuidSchema).min(1).max(50),
        operator: operatorSchema,
        phone: z.string().min(6).max(25).optional(),
        methodId: uuidSchema.optional(),
        idempotencyKey: z.string().min(8).max(100).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await initiatePayment(deps, auth.id, req.body);
      send(res, result, result.replayed ? 200 : 201);
    }),
  );

  // --- Personal transaction history (payments + payouts) ---
  router.get(
    '/payments',
    validate({
      query: paginationQuerySchema.extend({
        filter: z.enum(['all', 'contributions', 'payouts', 'pending', 'failed']).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const paging = parsePagination(req.query as any);
      const filter = ((req.query as any).filter as string) ?? 'all';
      const result = await listTransactions(db, auth.id, filter as any, paging);
      send(res, { transactions: result.transactions }, 200, pageMeta(paging, result.total));
    }),
  );

  router.get(
    '/payments/:paymentId',
    validate({ params: paymentIdParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const row = await db.query<{ id: string; user_id: string }>('SELECT id, user_id FROM payments WHERE id = $1', [req.params.paymentId]);
      if (row.rows.length === 0) throw notFound('PAYMENT_NOT_FOUND', 'Paiement introuvable.');
      if (row.rows[0].user_id !== auth.id && auth.role !== 'ADMIN') throw forbidden('NOT_YOUR_PAYMENT', 'Ce paiement ne t’appartient pas.');
      send(res, { payment: await getPaymentDetail(db, req.params.paymentId) });
    }),
  );

  router.post(
    '/payments/:paymentId/verify',
    validate({ params: paymentIdParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await verifyPayment(deps, auth.id, req.params.paymentId, { isAdmin: auth.role === 'ADMIN' });
      send(res, result);
    }),
  );

  return router;
}

/** Webhook routes: authenticated by provider signature, not by user session. */
export function createPaymentsWebhookRouter(deps: AppDeps): Router {
  const router = Router();
  router.post(
    '/payments/webhooks/:provider',
    asyncHandler(async (req, res) => {
      const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
      const result = await processWebhook(deps, req.params.provider, req.headers, rawBody);
      send(res, result);
    }),
  );
  return router;
}

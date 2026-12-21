import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import { getPayoutDetail, initiatePayout, listPayouts, verifyPayout } from './service';

export function createPayoutsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/payouts',
    validate({ query: paginationQuerySchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const paging = parsePagination(req.query as any);
      const { payouts, total } = await listPayouts(db, auth.id, paging);
      send(res, { payouts }, 200, pageMeta(paging, total));
    }),
  );

  router.get(
    '/payouts/:payoutId',
    validate({ params: z.object({ payoutId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const payout = await db.query<{ id: string; beneficiary_user_id: string }>('SELECT * FROM payouts WHERE id = $1', [req.params.payoutId]);
      if (payout.rows.length === 0) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
      if (payout.rows[0].beneficiary_user_id !== auth.id) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
      send(res, { payout: await getPayoutDetail(db, req.params.payoutId) });
    }),
  );

  router.post(
    '/payouts/:payoutId/initiate',
    validate({
      params: z.object({ payoutId: uuidSchema }),
      body: z.object({ paymentMethodId: uuidSchema.optional() }).default({}),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await initiatePayout(deps, auth.id, req.params.payoutId, { paymentMethodId: req.body.paymentMethodId });
      send(res, result);
    }),
  );

  router.post(
    '/payouts/:payoutId/verify',
    validate({ params: z.object({ payoutId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await verifyPayout(deps, auth.id, req.params.payoutId);
      send(res, result);
    }),
  );

  return router;
}

import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { toDateString } from '../../shared/events';
import { notFound } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { uuidSchema } from '../../shared/schemas';
import { maskPhone } from '../../shared/phone';
import { getCycleOr404, type TurnRow } from '../groups/service';
import { requireGroupMember } from '../permissions';
import { getTurnsWithDetails } from '../groups/detail';

export function createTurnsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/turns/:turnId',
    validate({ params: z.object({ turnId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const turnRow = await db.query<TurnRow>('SELECT * FROM turns WHERE id = $1', [req.params.turnId]);
      if (turnRow.rows.length === 0) throw notFound('TURN_NOT_FOUND', 'Tour introuvable.');
      const turn = turnRow.rows[0];
      const cycle = await getCycleOr404(db, turn.cycle_id);
      const { group } = await requireGroupMember(db, cycle.group_id, auth.id);

      const allTurns = await getTurnsWithDetails(db, cycle.id);
      const detail = allTurns.find((t) => t.id === turn.id)!;

      const period = await db.query<any>(
        'SELECT * FROM contribution_periods WHERE cycle_id = $1 AND period_number = $2',
        [cycle.id, turn.turn_number],
      );
      let collection: Record<string, unknown> | null = null;
      if (period.rows.length > 0) {
        const stats = await db.query<any>(
          `SELECT COALESCE(sum(expected_amount), 0)::int AS expected_total,
                  COALESCE(sum(confirmed_amount), 0)::int AS collected_total,
                  count(*)::int AS contributions_total,
                  count(*) FILTER (WHERE status = 'PAID')::int AS contributions_paid
           FROM contributions WHERE contribution_period_id = $1`,
          [period.rows[0].id],
        );
        collection = {
          periodId: period.rows[0].id,
          periodNumber: period.rows[0].period_number,
          dueDate: toDateString(period.rows[0].due_date),
          expectedTotal: stats.rows[0].expected_total,
          collectedTotal: stats.rows[0].collected_total,
          contributionsTotal: stats.rows[0].contributions_total,
          contributionsPaid: stats.rows[0].contributions_paid,
          complete: stats.rows[0].contributions_total > 0 && stats.rows[0].contributions_paid === stats.rows[0].contributions_total,
        };
      }

      const payoutRow = await db.query<any>('SELECT * FROM payouts WHERE turn_id = $1', [turn.id]);
      const payout = payoutRow.rows[0]
        ? {
            id: payoutRow.rows[0].id,
            status: payoutRow.rows[0].status,
            netAmount: Number(payoutRow.rows[0].amount),
            providerFee: Number(payoutRow.rows[0].provider_fee),
            currency: payoutRow.rows[0].currency,
            operator: payoutRow.rows[0].operator,
            phoneMasked: payoutRow.rows[0].phone ? maskPhone(payoutRow.rows[0].phone) : null,
            beneficiaryUserId: payoutRow.rows[0].beneficiary_user_id,
            failureReason: payoutRow.rows[0].failure_reason,
            createdAt: payoutRow.rows[0].created_at,
            updatedAt: payoutRow.rows[0].updated_at,
          }
        : null;

      send(res, {
        turn: detail,
        group: { id: group.id, name: group.name },
        collection,
        payout,
        isBeneficiary: turn.beneficiary_user_id === auth.id,
      });
    }),
  );

  return router;
}

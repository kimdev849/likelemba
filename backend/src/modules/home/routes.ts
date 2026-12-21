import { Router, type RequestHandler } from 'express';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { toDateString } from '../../shared/events';
import { asyncHandler, send } from '../../shared/http';
import { todayDateString } from '../../shared/schedule';
import { derivePeriodStatus, listUserGroups } from '../groups/service';

/**
 * Aggregated data for the Home tab: active groups, next contributions,
 * next payout, recent groups and unread notifications. All values are computed
 * from real database rows.
 */
export function createHomeRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/me/home',
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const groups = await listUserGroups(db, auth.id);
      const inProgress = groups.filter((g) => ['DRAFT', 'PENDING', 'READY', 'ACTIVE'].includes(g.status));

      const today = todayDateString();
      const unpaid = await db.query<any>(
        `SELECT c.id, c.contribution_period_id, c.expected_amount, c.confirmed_amount, c.status, c.due_date,
                cp.period_number, cy.id AS cycle_id, cy.status AS cycle_status, g.id AS group_id, g.name AS group_name, c.currency
         FROM contributions c
         JOIN contribution_periods cp ON cp.id = c.contribution_period_id
         JOIN cycles cy ON cy.id = c.cycle_id
         JOIN groups g ON g.id = cy.group_id
         WHERE c.user_id = $1 AND cy.status = 'ACTIVE' AND c.status NOT IN ('PAID','CANCELLED')
         ORDER BY c.due_date ASC, cp.period_number ASC`,
        [auth.id],
      );

      // Group unpaid contributions by group, keep the nearest period of each group.
      const byGroup = new Map<string, any[]>();
      for (const row of unpaid.rows) {
        const list = byGroup.get(row.group_id) ?? [];
        list.push(row);
        byGroup.set(row.group_id, list);
      }
      const nextContributions: any[] = [];
      for (const [groupId, rowsAll] of byGroup) {
        const firstPeriodId = rowsAll[0].contribution_period_id;
        const items = rowsAll.filter((r) => r.contribution_period_id === firstPeriodId);
        const ids = items.map((r) => r.id);
        const pending = await db.query<any>(
          `SELECT DISTINCT p.id, p.status, p.total_debited, p.operator
           FROM payments p JOIN payment_items pi ON pi.payment_id = p.id
           WHERE p.user_id = $1 AND p.status IN ('CREATED','INITIATED','PENDING') AND pi.contribution_id = ANY($2::uuid[])
           LIMIT 1`,
          [auth.id, ids],
        );
        const pendingRow = pending.rows[0] ?? null;
        const derived = derivePeriodStatus(items, pendingRow?.id ?? null, today);
        nextContributions.push({
          groupId,
          groupName: items[0].group_name,
          cycleId: items[0].cycle_id,
          periodId: firstPeriodId,
          periodNumber: items[0].period_number,
          dueDate: toDateString(items[0].due_date),
          headsCount: items.length,
          amountDue: derived.amountDue,
          amountPaid: derived.amountPaid,
          currency: items[0].currency,
          status: pendingRow ? 'PENDING' : derived.status,
          contributionIds: ids,
          pendingPaymentId: pendingRow?.id ?? null,
          pendingPaymentStatus: pendingRow?.status ?? null,
          pendingPaymentTotalDebited: pendingRow ? Number(pendingRow.total_debited) : null,
        });
      }
      nextContributions.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
      const nextContributionsTotal = nextContributions.reduce((sum, c) => sum + c.amountDue, 0);

      // Next scheduled payout for the user.
      const nextPayoutRow = await db.query<any>(
        `SELECT t.id AS turn_id, t.turn_number, t.scheduled_date, t.status AS turn_status,
                cy.id AS cycle_id, cy.total_heads, cy.contribution_amount_per_head, cy.currency,
                g.id AS group_id, g.name AS group_name, cp.id AS period_id,
                (SELECT COALESCE(sum(c.confirmed_amount), 0)::int FROM contributions c WHERE c.contribution_period_id = cp.id) AS collected
         FROM turns t
         JOIN cycles cy ON cy.id = t.cycle_id
         JOIN groups g ON g.id = cy.group_id
         LEFT JOIN contribution_periods cp ON cp.cycle_id = cy.id AND cp.period_number = t.turn_number
         WHERE t.beneficiary_user_id = $1 AND cy.status = 'ACTIVE' AND t.status <> 'PAID'
         ORDER BY t.turn_number ASC LIMIT 1`,
        [auth.id],
      );
      const np = nextPayoutRow.rows[0];
      const nextPayout = np
        ? {
            groupId: np.group_id,
            groupName: np.group_name,
            cycleId: np.cycle_id,
            turnId: np.turn_id,
            turnNumber: np.turn_number,
            totalTurns: np.total_heads,
            scheduledDate: toDateString(np.scheduled_date),
            estimatedPot: Number(np.contribution_amount_per_head) * np.total_heads,
            collectedAmount: np.collected,
            currency: np.currency,
            status: np.turn_status,
          }
        : null;

      const unread = await db.query<{ c: number }>(
        'SELECT count(*)::int AS c FROM notifications WHERE user_id = $1 AND read_at IS NULL',
        [auth.id],
      );

      send(res, {
        summary: {
          activeGroupsCount: inProgress.length,
          nextContributionsTotal,
          nextContributionsCurrency: 'XAF',
          nextPayout: nextPayout
            ? {
                groupName: nextPayout.groupName,
                amount: nextPayout.estimatedPot,
                netCollected: nextPayout.collectedAmount,
                scheduledDate: nextPayout.scheduledDate,
                turnNumber: nextPayout.turnNumber,
                totalTurns: nextPayout.totalTurns,
                currency: nextPayout.currency,
              }
            : null,
        },
        nextContributions,
        nextPayout,
        recentGroups: groups.slice(0, 5),
        unreadNotifications: unread.rows[0]?.c ?? 0,
      });
    }),
  );

  return router;
}

import type { Queryable } from '../../database/driver';
import { query, queryOne } from '../../database/sql';
import { toDateString } from '../../shared/events';
import { todayDateString } from '../../shared/schedule';
import type { GroupRow, Membership } from '../permissions';
import {
  derivePeriodStatus,
  getLatestCycle,
  serializeCycle,
  serializeGroup,
  type CycleRow,
  type TurnRow,
} from './service';

export async function buildGroupDetail(q: Queryable, group: GroupRow, membership: Membership, userId: string) {
  const owner = await queryOne<{ id: string; first_name: string | null; last_name: string | null }>(
    q,
    'SELECT id, first_name, last_name FROM users WHERE id = $1',
    [group.owner_id],
  );
  const membersCount = await queryOne<{ c: number }>(
    q,
    `SELECT count(*)::int AS c FROM group_members WHERE group_id = $1 AND status = 'ACTIVE'`,
    [group.id],
  );
  const latest = await getLatestCycle(q, group.id);

  const cyclesRes = await query<any>(
    q,
    `SELECT c.*,
       (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id) AS turns_count,
       (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id AND t.status = 'PAID') AS paid_turns
     FROM cycles c WHERE c.group_id = $1 ORDER BY c.cycle_number DESC`,
    [group.id],
  );
  const cycles = cyclesRes.rows.map((c: any) => ({
    ...serializeCycle(c as CycleRow),
    progress: {
      paidTurns: c.paid_turns,
      totalTurns: c.turns_count,
      percent: c.turns_count > 0 ? Math.round((c.paid_turns / c.turns_count) * 100) : 0,
    },
  }));

  let cycleDetail: Record<string, unknown> | null = null;
  if (latest) {
    const turnsRes = await query<any>(
      q,
      `SELECT t.*, u.first_name AS beneficiary_first_name, u.last_name AS beneficiary_last_name,
              h.head_number, gm.user_id AS head_owner_user_id
       FROM turns t
       JOIN users u ON u.id = t.beneficiary_user_id
       JOIN heads h ON h.id = t.head_id
       JOIN group_members gm ON gm.id = h.group_member_id
       WHERE t.cycle_id = $1 ORDER BY t.turn_number ASC`,
      [latest.id],
    );
    const turns = turnsRes.rows as any[];
    const paidTurns = turns.filter((t) => t.status === 'PAID').length;
    const nextTurnRow = turns.find((t) => t.status !== 'PAID') ?? null;
    const nextDue = await queryOne<{ d: Date }>(
      q,
      `SELECT min(due_date) AS d FROM contribution_periods WHERE cycle_id = $1 AND status = 'OPEN'`,
      [latest.id],
    );
    const myHeadsRow = await queryOne<{ c: number }>(
      q,
      `SELECT count(*)::int AS c FROM heads WHERE cycle_id = $1 AND group_member_id = $2 AND status = 'ACTIVE'`,
      [latest.id, membership.id],
    );
    const myParticipation = await queryOne<{ status: string }>(
      q,
      'SELECT status FROM cycle_participants WHERE cycle_id = $1 AND group_member_id = $2',
      [latest.id, membership.id],
    );
    const participantCounts = await queryOne<{ total: number; confirmed: number }>(
      q,
      `SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'CONFIRMED')::int AS confirmed
       FROM cycle_participants WHERE cycle_id = $1`,
      [latest.id],
    );

    // My next due contributions (for the "prochaine cotisation" card).
    const myAll = await query<any>(
      q,
      `SELECT c.id, c.contribution_period_id, cp.period_number, cp.due_date, c.expected_amount, c.confirmed_amount, c.status
       FROM contributions c JOIN contribution_periods cp ON cp.id = c.contribution_period_id
       WHERE c.cycle_id = $1 AND c.user_id = $2 AND c.status <> 'CANCELLED'
       ORDER BY cp.period_number ASC, c.created_at ASC`,
      [latest.id, userId],
    );
    const firstUnpaid = myAll.rows.find((c: any) => c.status !== 'PAID');
    let myNextDue: Record<string, unknown> | null = null;
    if (firstUnpaid) {
      const periodId = firstUnpaid.contribution_period_id;
      // All my heads of that period (paid + unpaid) give the true partial status.
      const items = myAll.rows.filter((c: any) => c.contribution_period_id === periodId);
      const unpaid = items.filter((c: any) => c.status !== 'PAID');
      const contributionIds = unpaid.map((c: any) => c.id);
      const pending = await queryOne<{ id: string; status: string; total_debited: number; operator: string }>(
        q,
        `SELECT DISTINCT p.id, p.status, p.total_debited, p.operator
         FROM payments p JOIN payment_items pi ON pi.payment_id = p.id
         WHERE p.user_id = $1 AND p.status IN ('CREATED','INITIATED','PENDING') AND pi.contribution_id = ANY($2::uuid[])
         LIMIT 1`,
        [userId, contributionIds],
      );
      const derived = derivePeriodStatus(items, pending?.id ?? null, todayDateString());
      myNextDue = {
        periodId,
        periodNumber: items[0].period_number,
        dueDate: toDateString(items[0].due_date),
        amountDue: derived.amountDue,
        amountPaid: derived.amountPaid,
        headsCount: contributionIds.length,
        contributionIds,
        status: pending ? 'PENDING' : derived.status,
        pendingPaymentId: pending?.id ?? null,
        pendingPaymentStatus: pending?.status ?? null,
        pendingPaymentTotalDebited: pending ? Number(pending.total_debited) : null,
      };
    }

    cycleDetail = {
      ...serializeCycle(latest),
      turnsCount: turns.length,
      paidTurns,
      progress: {
        paidTurns,
        totalTurns: turns.length,
        percent: turns.length > 0 ? Math.round((paidTurns / turns.length) * 100) : 0,
      },
      nextDueDate: toDateString(nextDue?.d),
      nextTurn: nextTurnRow
        ? {
            id: nextTurnRow.id,
            turnNumber: nextTurnRow.turn_number,
            status: nextTurnRow.status,
            scheduledDate: toDateString(nextTurnRow.scheduled_date),
            beneficiaryUserId: nextTurnRow.beneficiary_user_id,
            beneficiaryFirstName: nextTurnRow.beneficiary_first_name,
            beneficiaryLastName: nextTurnRow.beneficiary_last_name,
          }
        : null,
      myHeads: myHeadsRow?.c ?? 0,
      myParticipationStatus: myParticipation?.status ?? null,
      validation: {
        confirmed: participantCounts?.confirmed ?? 0,
        total: participantCounts?.total ?? 0,
      },
      myNextDue,
    };
  }

  return {
    group: serializeGroup(group, {
      role: membership.role,
      membershipId: membership.id,
      membersCount: membersCount?.c ?? 0,
      owner: owner ? { id: owner.id, firstName: owner.first_name, lastName: owner.last_name } : null,
    }),
    cycle: cycleDetail,
    cycles,
  };
}

export async function getTurnsWithDetails(q: Queryable, cycleId: string) {
  const res = await query<any>(
    q,
    `SELECT t.*, u.first_name AS beneficiary_first_name, u.last_name AS beneficiary_last_name,
            h.head_number, gm.id AS group_member_id, gm.user_id AS head_owner_user_id,
            hu.first_name AS head_owner_first_name
     FROM turns t
     JOIN users u ON u.id = t.beneficiary_user_id
     JOIN heads h ON h.id = t.head_id
     JOIN group_members gm ON gm.id = h.group_member_id
     JOIN users hu ON hu.id = gm.user_id
     WHERE t.cycle_id = $1 ORDER BY t.turn_number ASC`,
    [cycleId],
  );
  return res.rows.map((t: any) => ({
    id: t.id,
    cycleId: t.cycle_id,
    headId: t.head_id,
    turnNumber: t.turn_number,
    beneficiaryUserId: t.beneficiary_user_id,
    beneficiaryFirstName: t.beneficiary_first_name,
    beneficiaryLastName: t.beneficiary_last_name,
    headNumber: t.head_number,
    headOwnerUserId: t.head_owner_user_id,
    headOwnerFirstName: t.head_owner_first_name,
    scheduledDate: toDateString(t.scheduled_date),
    status: t.status as TurnRow['status'],
  }));
}

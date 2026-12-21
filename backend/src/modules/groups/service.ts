import type { Queryable } from '../../database/driver';
import { query, queryOne } from '../../database/sql';
import { toDateString } from '../../shared/events';
import { notFound } from '../../shared/errors';
import type { GroupRow, Membership } from '../permissions';

export type CycleRow = {
  id: string;
  group_id: string;
  cycle_number: number;
  contribution_amount_per_head: number;
  currency: string;
  frequency: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
  start_date: Date | string | null;
  end_date: Date | string | null;
  total_heads: number;
  late_rule: string | null;
  status: 'DRAFT' | 'PENDING_VALIDATION' | 'READY' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
  created_at: Date;
  updated_at: Date;
};

export type TurnRow = {
  id: string;
  cycle_id: string;
  head_id: string;
  turn_number: number;
  beneficiary_user_id: string;
  scheduled_date: Date | string | null;
  status: 'UPCOMING' | 'IN_PROGRESS' | 'CONTRIBUTIONS_COMPLETE' | 'PAYOUT_PENDING' | 'PAID' | 'DISPUTED';
  created_at: Date;
  updated_at: Date;
};

export async function getLiveCycle(q: Queryable, groupId: string): Promise<CycleRow | undefined> {
  return queryOne<CycleRow>(
    q,
    `SELECT * FROM cycles WHERE group_id = $1 AND status IN ('DRAFT','PENDING_VALIDATION','READY','ACTIVE') ORDER BY cycle_number DESC LIMIT 1`,
    [groupId],
  );
}

export async function getLatestCycle(q: Queryable, groupId: string): Promise<CycleRow | undefined> {
  return queryOne<CycleRow>(
    q,
    'SELECT * FROM cycles WHERE group_id = $1 ORDER BY cycle_number DESC LIMIT 1',
    [groupId],
  );
}

export async function getCycleOr404(q: Queryable, cycleId: string): Promise<CycleRow> {
  const cycle = await queryOne<CycleRow>(q, 'SELECT * FROM cycles WHERE id = $1', [cycleId]);
  if (!cycle) throw notFound('CYCLE_NOT_FOUND', 'Cycle introuvable.');
  return cycle;
}

export function serializeCycle(c: CycleRow) {
  return {
    id: c.id,
    groupId: c.group_id,
    cycleNumber: c.cycle_number,
    amountPerHead: Number(c.contribution_amount_per_head),
    currency: c.currency,
    frequency: c.frequency,
    startDate: toDateString(c.start_date),
    endDate: toDateString(c.end_date),
    totalHeads: c.total_heads,
    expectedPot: Number(c.contribution_amount_per_head) * c.total_heads,
    lateRule: c.late_rule,
    status: c.status,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  };
}

export function serializeGroup(g: GroupRow, extra: Record<string, unknown> = {}) {
  return {
    id: g.id,
    name: g.name,
    description: g.description,
    imageUrl: g.image_url,
    ownerId: g.owner_id,
    status: g.status,
    createdAt: g.created_at,
    updatedAt: g.updated_at,
    ...extra,
  };
}

export async function recalcTotalHeads(q: Queryable, cycleId: string): Promise<number> {
  const row = await queryOne<{ c: number }>(
    q,
    `SELECT count(*)::int AS c FROM heads WHERE cycle_id = $1 AND status = 'ACTIVE'`,
    [cycleId],
  );
  const total = row?.c ?? 0;
  await q.query('UPDATE cycles SET total_heads = $2, updated_at = now() WHERE id = $1', [cycleId, total]);
  return total;
}

/** Renumber turns of a cycle to 1..N keeping their current order. */
export async function renumberTurns(q: Queryable, cycleId: string): Promise<void> {
  const turns = await query<TurnRow>(q, 'SELECT * FROM turns WHERE cycle_id = $1 ORDER BY turn_number ASC', [cycleId]);
  let expected = 1;
  for (const turn of turns.rows) {
    if (turn.turn_number !== expected) {
      await q.query('UPDATE turns SET turn_number = $2, updated_at = now() WHERE id = $1', [turn.id, expected]);
    }
    expected += 1;
  }
}

/** Group list item used by GET /groups and GET /me/home. */
export async function listUserGroups(
  q: Queryable,
  userId: string,
  options: { filter?: 'active' | 'pending' | 'completed'; limit?: number; offset?: number } = {},
) {
  const params: unknown[] = [userId];
  let where = `gm.user_id = $1 AND gm.status = 'ACTIVE'`;
  if (options.filter === 'active') where += ` AND g.status IN ('READY','ACTIVE')`;
  if (options.filter === 'pending') where += ` AND g.status IN ('DRAFT','PENDING')`;
  if (options.filter === 'completed') where += ` AND g.status IN ('COMPLETED','ARCHIVED')`;
  let limitSql = '';
  if (options.limit !== undefined) {
    params.push(options.limit, options.offset ?? 0);
    limitSql = ` LIMIT $${params.length - 1} OFFSET $${params.length}`;
  }
  const sql = `
    SELECT
      g.*,
      gm.role AS my_role,
      gm.id AS membership_id,
      (SELECT count(*)::int FROM group_members m WHERE m.group_id = g.id AND m.status = 'ACTIVE') AS members_count,
      c.id AS c_id,
      c.cycle_number AS c_cycle_number,
      c.contribution_amount_per_head AS c_amount,
      c.currency AS c_currency,
      c.frequency AS c_frequency,
      c.start_date AS c_start_date,
      c.end_date AS c_end_date,
      c.total_heads AS c_total_heads,
      c.status AS c_status,
      (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id) AS turns_count,
      (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id AND t.status = 'PAID') AS paid_turns,
      (SELECT min(cp.due_date) FROM contribution_periods cp WHERE cp.cycle_id = c.id AND cp.status = 'OPEN') AS next_due_date,
      nt.turn_number AS next_turn_number,
      nt.status AS next_turn_status,
      nt.scheduled_date AS next_turn_date,
      nt.beneficiary_first_name AS next_beneficiary_first_name,
      nt.beneficiary_user_id AS next_beneficiary_user_id
    FROM group_members gm
    JOIN groups g ON g.id = gm.group_id
    LEFT JOIN LATERAL (
      SELECT * FROM cycles WHERE group_id = g.id ORDER BY cycle_number DESC LIMIT 1
    ) c ON true
    LEFT JOIN LATERAL (
      SELECT t.turn_number, t.status, t.scheduled_date, t.beneficiary_user_id, u.first_name AS beneficiary_first_name
      FROM turns t JOIN users u ON u.id = t.beneficiary_user_id
      WHERE t.cycle_id = c.id AND t.status <> 'PAID'
      ORDER BY t.turn_number ASC LIMIT 1
    ) nt ON true
    WHERE ${where}
    ORDER BY g.updated_at DESC
    ${limitSql}
  `;

  const res = await query<any>(q, sql, params);
  return res.rows.map((r) => {
    const totalTurns = r.turns_count ?? 0;
    const paidTurns = r.paid_turns ?? 0;
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      imageUrl: r.image_url,
      status: r.status,
      role: r.my_role,
      membersCount: r.members_count ?? 0,
      cycle: r.c_id
        ? {
            id: r.c_id,
            cycleNumber: r.c_cycle_number,
            status: r.c_status,
            amountPerHead: Number(r.c_amount),
            currency: r.c_currency,
            frequency: r.c_frequency,
            startDate: toDateString(r.c_start_date),
            totalHeads: r.c_total_heads,
            expectedPot: Number(r.c_amount) * r.c_total_heads,
            progress: {
              paidTurns,
              totalTurns,
              percent: totalTurns > 0 ? Math.round((paidTurns / totalTurns) * 100) : 0,
            },
            nextDueDate: toDateString(r.next_due_date),
            nextTurn: r.next_turn_number
              ? {
                  turnNumber: r.next_turn_number,
                  status: r.next_turn_status,
                  scheduledDate: toDateString(r.next_turn_date),
                  beneficiaryUserId: r.next_beneficiary_user_id,
                  beneficiaryFirstName: r.next_beneficiary_first_name,
                }
              : null,
          }
        : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });
}

export async function getGroupCounts(q: Queryable, userId: string) {
  const row = await queryOne<{ total: number }>(
    q,
    `SELECT count(*)::int AS total FROM group_members gm JOIN groups g ON g.id = gm.group_id
     WHERE gm.user_id = $1 AND gm.status = 'ACTIVE'`,
    [userId],
  );
  return { total: row?.total ?? 0 };
}

export type DerivedContributionStatus = 'TO_PAY' | 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'LATE' | 'FAILED';

/** Derive the displayed status of a group of contributions for one period. */
export function derivePeriodStatus(
  items: Array<{ status: string; expected_amount: number; confirmed_amount: number; due_date: Date | string }>,
  pendingPaymentId: string | null,
  today: string,
): { status: DerivedContributionStatus; amountDue: number; amountPaid: number } {
  const amountDue = items.reduce((sum, c) => sum + Math.max(0, Number(c.expected_amount) - Number(c.confirmed_amount)), 0);
  const amountPaid = items.reduce((sum, c) => sum + Number(c.confirmed_amount), 0);
  if (amountDue === 0) return { status: 'PAID', amountDue: 0, amountPaid };
  if (pendingPaymentId) return { status: 'PENDING', amountDue, amountPaid };
  const hasLate = items.some((c) => c.status === 'LATE' || (c.status !== 'PAID' && toDateString(c.due_date)! < today));
  if (hasLate) return { status: 'LATE', amountDue, amountPaid };
  if (amountPaid > 0) return { status: 'PARTIALLY_PAID', amountDue, amountPaid };
  if (items.some((c) => c.status === 'FAILED')) return { status: 'FAILED', amountDue, amountPaid };
  return { status: 'TO_PAY', amountDue, amountPaid };
}

export function membershipRole(m: Membership): 'OWNER' | 'MEMBER' {
  return m.role;
}

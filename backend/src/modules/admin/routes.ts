import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import type { Queryable } from '../../database/driver';
import { query, queryOne } from '../../database/sql';
import { getAuthUser, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { notify, toDateString, writeAudit } from '../../shared/events';
import { badRequest, badGateway, conflict, notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { maskPhone } from '../../shared/phone';
import { paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import { serializeCycle } from '../groups/service';
import { serializePayment, verifyPayment } from '../payments/service';
import { applyPayoutOutcome, serializePayout } from '../payouts/service';
import { serializeUser, type UserRow } from '../users/serialize';

const COMPLAINT_STATUSES = ['NEW', 'IN_PROGRESS', 'WAITING_INFO', 'RESOLVED', 'REJECTED'] as const;

function likeParam(value: string): string {
  return `%${value.replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
}

async function userWithCounts(q: Queryable, userId: string) {
  const row = await queryOne<any>(
    q,
    `SELECT u.*,
       (SELECT count(*)::int FROM group_members gm WHERE gm.user_id = u.id AND gm.status = 'ACTIVE') AS groups_count,
       (SELECT count(*)::int FROM payments p WHERE p.user_id = u.id) AS payments_count,
       (SELECT count(*)::int FROM payouts po WHERE po.beneficiary_user_id = u.id) AS payouts_count
     FROM users u WHERE u.id = $1`,
    [userId],
  );
  if (!row) return null;
  return {
    ...serializeUser(row as UserRow),
    groupsCount: row.groups_count ?? 0,
    paymentsCount: row.payments_count ?? 0,
    payoutsCount: row.payouts_count ?? 0,
    updatedAt: row.updated_at,
  };
}

/**
 * Admin back-office API (phase 2). Every route requires an authenticated
 * user with the ADMIN role. All mutations are written to audit_logs.
 */
export function createAdminRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db, env, paymentProvider } = deps;
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  // ---------------------------------------------------------------------------
  // Overview dashboard
  // ---------------------------------------------------------------------------
  router.get(
    '/overview',
    asyncHandler(async (_req, res) => {
      const [users, groups, cycles, payments, payouts, complaints, webhooks, recentPayments, recentPayouts, recentComplaints] =
        await Promise.all([
          queryOne<any>(
            db,
            `SELECT count(*)::int AS total,
               count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
               count(*) FILTER (WHERE status = 'SUSPENDED')::int AS suspended,
               count(*) FILTER (WHERE role = 'ADMIN')::int AS admins
             FROM users`,
          ),
          queryOne<any>(
            db,
            `SELECT count(*)::int AS total,
               count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
               count(*) FILTER (WHERE status IN ('DRAFT','PENDING','READY'))::int AS preparing,
               count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
               count(*) FILTER (WHERE status = 'SUSPENDED')::int AS suspended
             FROM groups`,
          ),
          queryOne<any>(db, `SELECT count(*)::int AS active FROM cycles WHERE status = 'ACTIVE'`),
          queryOne<any>(
            db,
            `SELECT count(*)::int AS total,
               count(*) FILTER (WHERE status IN ('CREATED','INITIATED','PENDING'))::int AS pending,
               count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
               count(*) FILTER (WHERE status IN ('FAILED','EXPIRED'))::int AS failed,
               COALESCE(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS collected,
               COALESCE(sum(provider_fee + platform_fee) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS fees
             FROM payments`,
          ),
          queryOne<any>(
            db,
            `SELECT count(*)::int AS total,
               count(*) FILTER (WHERE status IN ('CREATED','INITIATED','PENDING','VERIFICATION_REQUIRED'))::int AS pending,
               count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
               count(*) FILTER (WHERE status IN ('FAILED','EXPIRED'))::int AS failed,
               COALESCE(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS paid_out
             FROM payouts`,
          ),
          queryOne<any>(
            db,
            `SELECT count(*)::int AS total,
               count(*) FILTER (WHERE status IN ('NEW','IN_PROGRESS','WAITING_INFO'))::int AS open,
               count(*) FILTER (WHERE status = 'RESOLVED')::int AS resolved,
               count(*) FILTER (WHERE status = 'REJECTED')::int AS rejected
             FROM complaints`,
          ),
          queryOne<any>(
            db,
            `SELECT count(*)::int AS total,
               count(*) FILTER (WHERE created_at >= now() - interval '24 hours')::int AS last_24h,
               count(*) FILTER (WHERE processing_result IS NULL AND processed_at IS NULL)::int AS unprocessed,
               count(*) FILTER (WHERE processing_result IS NOT NULL AND processing_result <> 'NOT_FOUND')::int AS matched
             FROM webhook_events`,
          ),
          query(
            db,
            `SELECT p.id, p.internal_reference, p.amount, p.currency, p.status, p.operator, p.created_at,
                    u.phone AS user_phone, u.first_name, u.last_name, g.name AS group_name
             FROM payments p JOIN users u ON u.id = p.user_id JOIN groups g ON g.id = p.group_id
             ORDER BY p.created_at DESC LIMIT 8`,
          ),
          query(
            db,
            `SELECT po.id, po.internal_reference, po.amount, po.currency, po.status, po.operator, po.created_at,
                    u.phone AS beneficiary_phone, u.first_name, u.last_name, g.name AS group_name, t.turn_number
             FROM payouts po JOIN users u ON u.id = po.beneficiary_user_id
             JOIN groups g ON g.id = po.group_id LEFT JOIN turns t ON t.id = po.turn_id
             ORDER BY po.created_at DESC LIMIT 8`,
          ),
          query(
            db,
            `SELECT c.id, c.reference, c.category, c.status, c.created_at, c.description,
                    u.phone AS user_phone, u.first_name, u.last_name
             FROM complaints c JOIN users u ON u.id = c.user_id
             WHERE c.status IN ('NEW','IN_PROGRESS','WAITING_INFO')
             ORDER BY c.created_at DESC LIMIT 8`,
          ),
        ]);

      send(res, {
        users: {
          total: users?.total ?? 0,
          active: users?.active ?? 0,
          suspended: users?.suspended ?? 0,
          admins: users?.admins ?? 0,
        },
        groups: {
          total: groups?.total ?? 0,
          active: groups?.active ?? 0,
          preparing: groups?.preparing ?? 0,
          completed: groups?.completed ?? 0,
          suspended: groups?.suspended ?? 0,
        },
        cycles: { active: cycles?.active ?? 0 },
        payments: {
          total: payments?.total ?? 0,
          pending: payments?.pending ?? 0,
          succeeded: payments?.succeeded ?? 0,
          failed: payments?.failed ?? 0,
          collected: Number(payments?.collected ?? 0),
          fees: Number(payments?.fees ?? 0),
          currency: 'XAF',
        },
        payouts: {
          total: payouts?.total ?? 0,
          pending: payouts?.pending ?? 0,
          succeeded: payouts?.succeeded ?? 0,
          failed: payouts?.failed ?? 0,
          paidOut: Number(payouts?.paid_out ?? 0),
          currency: 'XAF',
        },
        complaints: {
          total: complaints?.total ?? 0,
          open: complaints?.open ?? 0,
          resolved: complaints?.resolved ?? 0,
          rejected: complaints?.rejected ?? 0,
        },
        webhooks: {
          total: webhooks?.total ?? 0,
          last24h: webhooks?.last_24h ?? 0,
          unprocessed: webhooks?.unprocessed ?? 0,
          matched: webhooks?.matched ?? 0,
        },
        recentPayments: recentPayments.rows.map((r: any) => ({
          id: r.id,
          reference: r.internal_reference,
          amount: Number(r.amount),
          currency: r.currency,
          status: r.status,
          operator: r.operator,
          createdAt: r.created_at,
          userName: [r.first_name, r.last_name].filter(Boolean).join(' ') || r.user_phone,
          userPhone: r.user_phone,
          groupName: r.group_name,
        })),
        recentPayouts: recentPayouts.rows.map((r: any) => ({
          id: r.id,
          reference: r.internal_reference,
          amount: Number(r.amount),
          currency: r.currency,
          status: r.status,
          operator: r.operator,
          createdAt: r.created_at,
          beneficiaryName: [r.first_name, r.last_name].filter(Boolean).join(' ') || r.beneficiary_phone,
          beneficiaryPhone: r.beneficiary_phone,
          groupName: r.group_name,
          turnNumber: r.turn_number,
        })),
        recentComplaints: recentComplaints.rows.map((r: any) => ({
          id: r.id,
          reference: r.reference,
          category: r.category,
          status: r.status,
          description: r.description,
          createdAt: r.created_at,
          userName: [r.first_name, r.last_name].filter(Boolean).join(' ') || r.user_phone,
          userPhone: r.user_phone,
        })),
      });
    }),
  );

  // ---------------------------------------------------------------------------
  // Statistics dashboard (real aggregated data, no fake values)
  // ---------------------------------------------------------------------------
  router.get(
    '/stats',
    validate({
      query: z.object({
        days: z.coerce.number().int().min(1).max(365).default(30),
      }),
    }),
    asyncHandler(async (req, res) => {
      const days = (req.query as any).days as number;
      const windowSql = `created_at >= now() - ($1::int * interval '1 day')`;
      const [
        dayRows,
        dailyUsers,
        dailyGroups,
        dailyPayments,
        dailyPayouts,
        dailyComplaints,
        users,
        groups,
        membersActive,
        cycles,
        paymentsTotals,
        payoutsTotals,
        complaints,
        paymentsByStatus,
        paymentsByOperator,
        payoutsByStatus,
        groupsByStatus,
        complaintsByCategory,
        topGroups,
        payingUsers,
      ] = await Promise.all([
        query<{ day: string }>(
          db,
          `SELECT to_char(d, 'YYYY-MM-DD') AS day
           FROM generate_series((CURRENT_DATE - ($1::int - 1))::timestamp, CURRENT_DATE::timestamp, interval '1 day') AS d
           ORDER BY d`,
          [days],
        ),
        query<any>(
          db,
          `SELECT to_char(created_at, 'YYYY-MM-DD') AS day, count(*)::int AS c
           FROM users WHERE ${windowSql} GROUP BY 1`,
          [days],
        ),
        query<any>(
          db,
          `SELECT to_char(created_at, 'YYYY-MM-DD') AS day, count(*)::int AS c
           FROM groups WHERE ${windowSql} GROUP BY 1`,
          [days],
        ),
        query<any>(
          db,
          `SELECT to_char(created_at, 'YYYY-MM-DD') AS day,
             count(*)::int AS total,
             count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
             COALESCE(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS collected,
             COALESCE(sum(provider_fee + platform_fee) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS fees
           FROM payments WHERE ${windowSql} GROUP BY 1`,
          [days],
        ),
        query<any>(
          db,
          `SELECT to_char(created_at, 'YYYY-MM-DD') AS day,
             count(*)::int AS total,
             count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
             COALESCE(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS paid_out,
             COALESCE(sum(provider_fee) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS fees
           FROM payouts WHERE ${windowSql} GROUP BY 1`,
          [days],
        ),
        query<any>(
          db,
          `SELECT to_char(created_at, 'YYYY-MM-DD') AS day, count(*)::int AS c
           FROM complaints WHERE ${windowSql} GROUP BY 1`,
          [days],
        ),
        queryOne<any>(
          db,
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
             count(*) FILTER (WHERE status = 'SUSPENDED')::int AS suspended,
             count(*) FILTER (WHERE role = 'ADMIN')::int AS admins,
             count(*) FILTER (WHERE ${windowSql})::int AS new_count
           FROM users`,
          [days],
        ),
        queryOne<any>(
          db,
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE status = 'ACTIVE')::int AS active,
             count(*) FILTER (WHERE status IN ('DRAFT','PENDING','READY'))::int AS preparing,
             count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
             count(*) FILTER (WHERE status = 'SUSPENDED')::int AS suspended,
             count(*) FILTER (WHERE ${windowSql})::int AS new_count
           FROM groups`,
          [days],
        ),
        queryOne<any>(db, `SELECT count(*)::int AS active FROM group_members WHERE status = 'ACTIVE'`),
        queryOne<any>(db, `SELECT count(*)::int AS active FROM cycles WHERE status = 'ACTIVE'`),
        queryOne<any>(
          db,
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE status IN ('CREATED','INITIATED','PENDING'))::int AS pending,
             count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
             count(*) FILTER (WHERE status IN ('FAILED','EXPIRED'))::int AS failed,
             COALESCE(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS collected,
             COALESCE(sum(provider_fee) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS provider_fees,
             COALESCE(sum(platform_fee) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS commission,
             COALESCE(sum(amount) FILTER (WHERE status IN ('CREATED','INITIATED','PENDING')), 0)::bigint AS pending_amount
           FROM payments WHERE ${windowSql}`,
          [days],
        ),
        queryOne<any>(
          db,
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE status IN ('CREATED','INITIATED','PENDING','VERIFICATION_REQUIRED'))::int AS pending,
             count(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
             count(*) FILTER (WHERE status IN ('FAILED','EXPIRED'))::int AS failed,
             COALESCE(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS paid_out,
             COALESCE(sum(provider_fee) FILTER (WHERE status = 'SUCCEEDED'), 0)::bigint AS provider_fees,
             COALESCE(sum(amount) FILTER (WHERE status IN ('CREATED','INITIATED','PENDING','VERIFICATION_REQUIRED')), 0)::bigint AS pending_amount
           FROM payouts WHERE ${windowSql}`,
          [days],
        ),
        queryOne<any>(
          db,
          `SELECT count(*)::int AS total,
             count(*) FILTER (WHERE status IN ('NEW','IN_PROGRESS','WAITING_INFO'))::int AS open,
             count(*) FILTER (WHERE status = 'RESOLVED')::int AS resolved,
             count(*) FILTER (WHERE status = 'REJECTED')::int AS rejected,
             count(*) FILTER (WHERE ${windowSql})::int AS new_count
           FROM complaints`,
          [days],
        ),
        query<any>(
          db,
          `SELECT status AS key, count(*)::int AS count, COALESCE(sum(amount), 0)::bigint AS amount
           FROM payments WHERE ${windowSql} GROUP BY status ORDER BY count DESC`,
          [days],
        ),
        query<any>(
          db,
          `SELECT operator AS key, count(*)::int AS count, COALESCE(sum(amount), 0)::bigint AS amount
           FROM payments WHERE status = 'SUCCEEDED' AND ${windowSql} GROUP BY operator ORDER BY amount DESC`,
          [days],
        ),
        query<any>(
          db,
          `SELECT status AS key, count(*)::int AS count, COALESCE(sum(amount), 0)::bigint AS amount
           FROM payouts WHERE ${windowSql} GROUP BY status ORDER BY count DESC`,
          [days],
        ),
        query<any>(db, `SELECT status AS key, count(*)::int AS count FROM groups GROUP BY status ORDER BY count DESC`),
        query<any>(
          db,
          `SELECT category AS key, count(*)::int AS count
           FROM complaints WHERE ${windowSql} GROUP BY category ORDER BY count DESC`,
          [days],
        ),
        query<any>(
          db,
          `SELECT g.id, g.name, g.status,
             COALESCE(sum(p.amount) FILTER (WHERE p.status = 'SUCCEEDED'), 0)::bigint AS collected,
             count(p.id) FILTER (WHERE p.status = 'SUCCEEDED')::int AS payments,
             (SELECT COALESCE(sum(po.amount), 0)::bigint FROM payouts po
               WHERE po.group_id = g.id AND po.status = 'SUCCEEDED'
                 AND po.created_at >= now() - ($1::int * interval '1 day')) AS paid_out,
             (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id AND gm.status = 'ACTIVE') AS members
           FROM groups g JOIN payments p ON p.group_id = g.id
           WHERE p.created_at >= now() - ($1::int * interval '1 day')
           GROUP BY g.id, g.name, g.status ORDER BY collected DESC LIMIT 5`,
          [days],
        ),
        queryOne<any>(
          db,
          `SELECT count(DISTINCT user_id)::int AS c FROM payments WHERE status = 'SUCCEEDED' AND ${windowSql}`,
          [days],
        ),
      ]);

      const userMap = new Map<string, number>(dailyUsers.rows.map((r: any) => [r.day, Number(r.c)]));
      const groupMap = new Map<string, number>(dailyGroups.rows.map((r: any) => [r.day, Number(r.c)]));
      const complaintMap = new Map<string, number>(dailyComplaints.rows.map((r: any) => [r.day, Number(r.c)]));
      const paymentMap = new Map<string, any>(dailyPayments.rows.map((r: any) => [r.day, r]));
      const payoutMap = new Map<string, any>(dailyPayouts.rows.map((r: any) => [r.day, r]));
      const series = dayRows.rows.map((r: { day: string }) => {
        const p = paymentMap.get(r.day);
        const po = payoutMap.get(r.day);
        return {
          day: r.day,
          newUsers: userMap.get(r.day) ?? 0,
          newGroups: groupMap.get(r.day) ?? 0,
          complaints: complaintMap.get(r.day) ?? 0,
          payments: Number(p?.total ?? 0),
          successfulPayments: Number(p?.succeeded ?? 0),
          collected: Number(p?.collected ?? 0),
          fees: Number(p?.fees ?? 0),
          payouts: Number(po?.total ?? 0),
          successfulPayouts: Number(po?.succeeded ?? 0),
          paidOut: Number(po?.paid_out ?? 0),
          payoutFees: Number(po?.fees ?? 0),
        };
      });

      const succeededPayments = Number(paymentsTotals?.succeeded ?? 0);
      const failedPayments = Number(paymentsTotals?.failed ?? 0);
      const settled = succeededPayments + failedPayments;
      const collected = Number(paymentsTotals?.collected ?? 0);
      const providerFees = Number(paymentsTotals?.provider_fees ?? 0);
      const commission = Number(paymentsTotals?.commission ?? 0);
      const paidOut = Number(payoutsTotals?.paid_out ?? 0);

      send(res, {
        period: {
          days,
          from: series[0]?.day ?? null,
          to: series[series.length - 1]?.day ?? null,
        },
        summary: {
          currency: 'XAF',
          users: {
            total: users?.total ?? 0,
            active: users?.active ?? 0,
            suspended: users?.suspended ?? 0,
            admins: users?.admins ?? 0,
            new: users?.new_count ?? 0,
            paying: payingUsers?.c ?? 0,
          },
          groups: {
            total: groups?.total ?? 0,
            active: groups?.active ?? 0,
            preparing: groups?.preparing ?? 0,
            completed: groups?.completed ?? 0,
            suspended: groups?.suspended ?? 0,
            new: groups?.new_count ?? 0,
            activeCycles: cycles?.active ?? 0,
            activeMembers: membersActive?.active ?? 0,
          },
          payments: {
            total: paymentsTotals?.total ?? 0,
            pending: paymentsTotals?.pending ?? 0,
            succeeded: succeededPayments,
            failed: failedPayments,
            collected,
            providerFees,
            commission,
            fees: providerFees + commission,
            pendingAmount: Number(paymentsTotals?.pending_amount ?? 0),
            successRate: settled > 0 ? Math.round((succeededPayments / settled) * 1000) / 10 : 0,
          },
          payouts: {
            total: payoutsTotals?.total ?? 0,
            pending: payoutsTotals?.pending ?? 0,
            succeeded: payoutsTotals?.succeeded ?? 0,
            failed: payoutsTotals?.failed ?? 0,
            paidOut,
            providerFees: Number(payoutsTotals?.provider_fees ?? 0),
            pendingAmount: Number(payoutsTotals?.pending_amount ?? 0),
          },
          complaints: {
            total: complaints?.total ?? 0,
            open: complaints?.open ?? 0,
            resolved: complaints?.resolved ?? 0,
            rejected: complaints?.rejected ?? 0,
            new: complaints?.new_count ?? 0,
          },
          net: {
            collectedMinusPaidOut: collected - paidOut,
            commission,
          },
        },
        series,
        breakdowns: {
          paymentsByStatus: paymentsByStatus.rows.map((r: any) => ({ key: r.key, count: Number(r.count), amount: Number(r.amount) })),
          paymentsByOperator: paymentsByOperator.rows.map((r: any) => ({ key: r.key, count: Number(r.count), amount: Number(r.amount) })),
          payoutsByStatus: payoutsByStatus.rows.map((r: any) => ({ key: r.key, count: Number(r.count), amount: Number(r.amount) })),
          groupsByStatus: groupsByStatus.rows.map((r: any) => ({ key: r.key, count: Number(r.count) })),
          complaintsByCategory: complaintsByCategory.rows.map((r: any) => ({ key: r.key, count: Number(r.count) })),
        },
        topGroups: topGroups.rows.map((r: any) => ({
          id: r.id,
          name: r.name,
          status: r.status,
          collected: Number(r.collected),
          paidOut: Number(r.paid_out),
          payments: Number(r.payments),
          members: Number(r.members),
        })),
      });
    }),
  );

  // ---------------------------------------------------------------------------
  // Users
  // ---------------------------------------------------------------------------
  router.get(
    '/users',
    validate({
      query: paginationQuerySchema.extend({
        search: z.string().trim().max(100).optional(),
        status: z.enum(['ACTIVE', 'SUSPENDED', 'DELETED']).optional(),
        role: z.enum(['MEMBER', 'ADMIN']).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.search) {
        params.push(likeParam(q.search));
        conds.push(`(u.phone ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length} OR COALESCE(u.first_name, '') ILIKE $${params.length} OR COALESCE(u.last_name, '') ILIKE $${params.length})`);
      }
      if (q.status) {
        params.push(q.status);
        conds.push(`u.status = $${params.length}`);
      }
      if (q.role) {
        params.push(q.role);
        conds.push(`u.role = $${params.length}`);
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(db, `SELECT count(*)::int AS c FROM users u ${where}`, params);
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT u.*,
           (SELECT count(*)::int FROM group_members gm WHERE gm.user_id = u.id AND gm.status = 'ACTIVE') AS groups_count,
           (SELECT count(*)::int FROM payments p WHERE p.user_id = u.id) AS payments_count,
           (SELECT count(*)::int FROM payouts po WHERE po.beneficiary_user_id = u.id) AS payouts_count
         FROM users u ${where}
         ORDER BY u.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          users: rows.rows.map((row: any) => ({
            ...serializeUser(row as UserRow),
            groupsCount: row.groups_count ?? 0,
            paymentsCount: row.payments_count ?? 0,
            payoutsCount: row.payouts_count ?? 0,
            updatedAt: row.updated_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  router.get(
    '/users/:userId',
    validate({ params: z.object({ userId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const user = await userWithCounts(db, req.params.userId);
      if (!user) throw notFound('USER_NOT_FOUND', 'Compte introuvable.');
      const memberships = await query<any>(
        db,
        `SELECT g.id, g.name, g.status, gm.role AS member_role, gm.status AS member_status, gm.joined_at
         FROM group_members gm JOIN groups g ON g.id = gm.group_id
         WHERE gm.user_id = $1 ORDER BY gm.joined_at DESC`,
        [req.params.userId],
      );
      const methods = await query<any>(db, 'SELECT * FROM payment_methods WHERE user_id = $1 ORDER BY created_at DESC', [req.params.userId]);
      const payments = await query<any>(
        db,
        `SELECT p.id, p.internal_reference, p.amount, p.currency, p.status, p.operator, p.created_at, g.name AS group_name
         FROM payments p JOIN groups g ON g.id = p.group_id WHERE p.user_id = $1 ORDER BY p.created_at DESC LIMIT 20`,
        [req.params.userId],
      );
      const payouts = await query<any>(
        db,
        `SELECT po.id, po.internal_reference, po.amount, po.currency, po.status, po.created_at, g.name AS group_name, t.turn_number
         FROM payouts po JOIN groups g ON g.id = po.group_id LEFT JOIN turns t ON t.id = po.turn_id
         WHERE po.beneficiary_user_id = $1 ORDER BY po.created_at DESC LIMIT 20`,
        [req.params.userId],
      );
      const notifications = await query<any>(
        db,
        `SELECT id, type, title, message, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 15`,
        [req.params.userId],
      );
      send(res, {
        user,
        groups: memberships.rows.map((m: any) => ({
          id: m.id,
          name: m.name,
          status: m.status,
          memberRole: m.member_role,
          memberStatus: m.member_status,
          joinedAt: m.joined_at,
        })),
        paymentMethods: methods.rows.map((m: any) => ({
          id: m.id,
          operator: m.provider,
          phoneMasked: maskPhone(m.phone),
          isDefault: m.is_default,
          verified: Boolean(m.verified_at),
          createdAt: m.created_at,
        })),
        payments: payments.rows.map((p: any) => ({
          id: p.id,
          reference: p.internal_reference,
          amount: Number(p.amount),
          currency: p.currency,
          status: p.status,
          operator: p.operator,
          groupName: p.group_name,
          createdAt: p.created_at,
        })),
        payouts: payouts.rows.map((p: any) => ({
          id: p.id,
          reference: p.internal_reference,
          amount: Number(p.amount),
          currency: p.currency,
          status: p.status,
          groupName: p.group_name,
          turnNumber: p.turn_number,
          createdAt: p.created_at,
        })),
        notifications: notifications.rows,
      });
    }),
  );

  router.patch(
    '/users/:userId',
    validate({
      params: z.object({ userId: uuidSchema }),
      body: z
        .object({
          status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
          role: z.enum(['MEMBER', 'ADMIN']).optional(),
          email: z.union([z.string().trim().max(120).email('Adresse e-mail invalide.'), z.null()]).optional(),
          reason: z.string().trim().max(500).optional(),
        })
        .refine((v) => v.status !== undefined || v.role !== undefined || v.email !== undefined, {
          message: 'Aucune modification fournie.',
        }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const targetId = req.params.userId;
      const { status, role, reason } = req.body;
      const emailPatch = req.body.email === undefined ? undefined : req.body.email === null ? null : String(req.body.email).trim().toLowerCase();
      if (targetId === auth.id && (status !== undefined || role !== undefined)) {
        throw badRequest('SELF_MODIFICATION_FORBIDDEN', 'Tu ne peux pas modifier ton propre statut ni ton propre rôle.');
      }
      await db.tx(async (tx) => {
        const target = await queryOne<UserRow>(tx, 'SELECT * FROM users WHERE id = $1 FOR UPDATE', [targetId]);
        if (!target) throw notFound('USER_NOT_FOUND', 'Compte introuvable.');
        if (target.status === 'DELETED') throw conflict('USER_DELETED', 'Ce compte est supprimé.');
        const losesAdmin =
          target.role === 'ADMIN' &&
          ((status !== undefined && status !== 'ACTIVE') || (role !== undefined && role === 'MEMBER'));
        if (losesAdmin) {
          const otherAdmins = await queryOne<{ c: number }>(
            tx,
            `SELECT count(*)::int AS c FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND id <> $1`,
            [targetId],
          );
          if ((otherAdmins?.c ?? 0) === 0) {
            throw conflict('LAST_ADMIN', 'Impossible de retirer le dernier administrateur actif.');
          }
        }
        const newStatus = status ?? target.status;
        const newRole = role ?? target.role;
        const oldEmail = (target as { email?: string | null }).email ?? null;
        const newEmail = emailPatch === undefined ? oldEmail : emailPatch;
        if (emailPatch !== undefined && emailPatch !== null && emailPatch !== oldEmail) {
          const taken = await queryOne<{ id: string }>(
            tx,
            'SELECT id FROM users WHERE lower(email) = $1 AND id <> $2',
            [emailPatch, targetId],
          );
          if (taken) throw conflict('EMAIL_ALREADY_USED', 'Cette adresse e-mail est déjà utilisée par un autre compte.');
        }
        await tx.query('UPDATE users SET status = $2, role = $3, email = $4, updated_at = now() WHERE id = $1', [
          targetId,
          newStatus,
          newRole,
          newEmail,
        ]);
        if (newStatus === 'SUSPENDED' && target.status !== 'SUSPENDED') {
          await tx.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [targetId]);
        }
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'ADMIN_USER_UPDATED',
          entityType: 'user',
          entityId: targetId,
          oldValue: { status: target.status, role: target.role, email: oldEmail },
          newValue: { status: newStatus, role: newRole, email: newEmail },
          reason: reason ?? null,
        });
        if (newStatus === 'SUSPENDED' && target.status !== 'SUSPENDED') {
          await notify(tx, env, {
            userId: targetId,
            type: 'SECURITY_ALERT',
            title: 'Compte suspendu',
            message: 'Ton compte LIKELEMBA+ a été suspendu. Contacte le support pour plus d’informations.',
            titleEn: 'Account suspended',
            messageEn: 'Your LIKELEMBA+ account has been suspended. Contact support for more information.',
            data: { status: 'SUSPENDED' },
          });
        }
      });
      const user = await userWithCounts(db, targetId);
      send(res, { user });
    }),
  );

  // ---------------------------------------------------------------------------
  // Groups
  // ---------------------------------------------------------------------------
  router.get(
    '/groups',
    validate({
      query: paginationQuerySchema.extend({
        search: z.string().trim().max(100).optional(),
        status: z.enum(['DRAFT', 'PENDING', 'READY', 'ACTIVE', 'SUSPENDED', 'COMPLETED', 'ARCHIVED']).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.search) {
        params.push(likeParam(q.search));
        conds.push(`(g.name ILIKE $${params.length} OR u.phone ILIKE $${params.length} OR COALESCE(u.first_name, '') ILIKE $${params.length})`);
      }
      if (q.status) {
        params.push(q.status);
        conds.push(`g.status = $${params.length}`);
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(
        db,
        `SELECT count(*)::int AS c FROM groups g JOIN users u ON u.id = g.owner_id ${where}`,
        params,
      );
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT g.*, u.phone AS owner_phone, u.first_name AS owner_first_name, u.last_name AS owner_last_name,
           (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id AND gm.status = 'ACTIVE') AS members_count,
           (SELECT count(*)::int FROM cycles c WHERE c.group_id = g.id) AS cycles_count,
           c.id AS c_id, c.cycle_number AS c_cycle_number, c.status AS c_status,
           c.contribution_amount_per_head AS c_amount, c.currency AS c_currency, c.frequency AS c_frequency,
           c.start_date AS c_start_date, c.end_date AS c_end_date, c.total_heads AS c_total_heads, c.late_rule AS c_late_rule,
           (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id) AS turns_count,
           (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id AND t.status = 'PAID') AS paid_turns
         FROM groups g
         JOIN users u ON u.id = g.owner_id
         LEFT JOIN LATERAL (SELECT * FROM cycles WHERE group_id = g.id ORDER BY cycle_number DESC LIMIT 1) c ON true
         ${where}
         ORDER BY g.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          groups: rows.rows.map((r: any) => ({
            id: r.id,
            name: r.name,
            description: r.description,
            status: r.status,
            owner: { id: r.owner_id, phone: r.owner_phone, firstName: r.owner_first_name, lastName: r.owner_last_name },
            membersCount: r.members_count ?? 0,
            cyclesCount: r.cycles_count ?? 0,
            latestCycle: r.c_id
              ? {
                  ...serializeCycle({
                    id: r.c_id,
                    group_id: r.id,
                    cycle_number: r.c_cycle_number,
                    contribution_amount_per_head: r.c_amount,
                    currency: r.c_currency,
                    frequency: r.c_frequency,
                    start_date: r.c_start_date,
                    end_date: r.c_end_date,
                    total_heads: r.c_total_heads,
                    late_rule: r.c_late_rule,
                    status: r.c_status,
                    created_at: r.created_at,
                    updated_at: r.updated_at,
                  }),
                  paidTurns: r.paid_turns ?? 0,
                  turnsCount: r.turns_count ?? 0,
                }
              : null,
            createdAt: r.created_at,
            updatedAt: r.updated_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  router.get(
    '/groups/:groupId',
    validate({ params: z.object({ groupId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const group = await queryOne<any>(
        db,
        `SELECT g.*, u.phone AS owner_phone, u.first_name AS owner_first_name, u.last_name AS owner_last_name
         FROM groups g JOIN users u ON u.id = g.owner_id WHERE g.id = $1`,
        [req.params.groupId],
      );
      if (!group) throw notFound('GROUP_NOT_FOUND', 'Groupe introuvable.');
      const members = await query<any>(
        db,
        `SELECT gm.id, gm.user_id, gm.role, gm.status, gm.joined_at, u.phone, u.first_name, u.last_name, u.status AS user_status
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1 ORDER BY (gm.role = 'OWNER') DESC, gm.joined_at ASC`,
        [group.id],
      );
      const cycles = await query<any>(
        db,
        `SELECT c.*,
           (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id) AS turns_count,
           (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id AND t.status = 'PAID') AS paid_turns,
           (SELECT COALESCE(sum(co.expected_amount), 0)::bigint FROM contributions co WHERE co.cycle_id = c.id) AS expected_total,
           (SELECT COALESCE(sum(co.confirmed_amount), 0)::bigint FROM contributions co WHERE co.cycle_id = c.id) AS confirmed_total
         FROM cycles c WHERE c.group_id = $1 ORDER BY c.cycle_number DESC`,
        [group.id],
      );
      const latest = cycles.rows[0] ?? null;
      let latestDetail: Record<string, unknown> | null = null;
      if (latest) {
        const turns = await query<any>(
          db,
          `SELECT t.*, u.first_name AS beneficiary_first_name, u.last_name AS beneficiary_last_name,
                  po.id AS payout_id, po.status AS payout_status, po.amount AS payout_amount, po.internal_reference AS payout_reference
           FROM turns t
           JOIN users u ON u.id = t.beneficiary_user_id
           LEFT JOIN payouts po ON po.turn_id = t.id
           WHERE t.cycle_id = $1 ORDER BY t.turn_number ASC`,
          [latest.id],
        );
        const heads = await query<any>(
          db,
          `SELECT h.id, h.head_number, h.status, gm.user_id, u.first_name, u.last_name, t.turn_number
           FROM heads h JOIN group_members gm ON gm.id = h.group_member_id JOIN users u ON u.id = gm.user_id
           LEFT JOIN turns t ON t.head_id = h.id AND t.cycle_id = h.cycle_id
           WHERE h.cycle_id = $1 ORDER BY gm.joined_at ASC, h.head_number ASC`,
          [latest.id],
        );
        latestDetail = {
          turns: turns.rows.map((t: any) => ({
            id: t.id,
            turnNumber: t.turn_number,
            beneficiaryUserId: t.beneficiary_user_id,
            beneficiaryFirstName: t.beneficiary_first_name,
            beneficiaryLastName: t.beneficiary_last_name,
            scheduledDate: toDateString(t.scheduled_date),
            status: t.status,
            payout: t.payout_id
              ? { id: t.payout_id, status: t.payout_status, amount: Number(t.payout_amount), reference: t.payout_reference }
              : null,
          })),
          heads: heads.rows.map((h: any) => ({
            id: h.id,
            headNumber: h.head_number,
            status: h.status,
            userName: [h.first_name, h.last_name].filter(Boolean).join(' ') || '—',
            turnNumber: h.turn_number,
          })),
        };
      }
      const events = await query<any>(
        db,
        `SELECT e.id, e.cycle_id, e.type, e.message, e.metadata, e.created_at, u.first_name AS actor_first_name
         FROM group_events e LEFT JOIN users u ON u.id = e.actor_id
         WHERE e.group_id = $1 ORDER BY e.created_at DESC LIMIT 60`,
        [group.id],
      );
      send(res, {
        group: {
          id: group.id,
          name: group.name,
          description: group.description,
          imageUrl: group.image_url,
          status: group.status,
          createdAt: group.created_at,
          updatedAt: group.updated_at,
          owner: { id: group.owner_id, phone: group.owner_phone, firstName: group.owner_first_name, lastName: group.owner_last_name },
        },
        members: members.rows.map((m: any) => ({
          id: m.id,
          userId: m.user_id,
          phone: m.phone,
          firstName: m.first_name,
          lastName: m.last_name,
          role: m.role,
          status: m.status,
          userStatus: m.user_status,
          joinedAt: m.joined_at,
        })),
        cycles: cycles.rows.map((c: any) => ({
          ...serializeCycle(c),
          paidTurns: c.paid_turns ?? 0,
          turnsCount: c.turns_count ?? 0,
          progress: {
            paidTurns: c.paid_turns ?? 0,
            totalTurns: c.turns_count ?? 0,
            percent: c.turns_count > 0 ? Math.round((c.paid_turns / c.turns_count) * 100) : 0,
          },
          expectedTotal: Number(c.expected_total ?? 0),
          confirmedTotal: Number(c.confirmed_total ?? 0),
        })),
        latestCycle: latestDetail,
        events: events.rows.map((e: any) => ({
          id: e.id,
          cycleId: e.cycle_id,
          type: e.type,
          message: e.message,
          metadata: e.metadata,
          actorFirstName: e.actor_first_name,
          createdAt: e.created_at,
        })),
      });
    }),
  );

  // ---------------------------------------------------------------------------
  // Payments
  // ---------------------------------------------------------------------------
  router.get(
    '/payments',
    validate({
      query: paginationQuerySchema.extend({
        status: z.enum(['CREATED', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVERSED', 'REFUND_PENDING', 'REFUNDED']).optional(),
        operator: z.enum(['MTN_MOMO', 'AIRTEL_MONEY']).optional(),
        search: z.string().trim().max(100).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.status) {
        params.push(q.status);
        conds.push(`p.status = $${params.length}`);
      }
      if (q.operator) {
        params.push(q.operator);
        conds.push(`p.operator = $${params.length}`);
      }
      if (q.search) {
        params.push(likeParam(q.search));
        conds.push(
          `(p.internal_reference ILIKE $${params.length} OR COALESCE(p.provider_reference, '') ILIKE $${params.length} OR p.phone ILIKE $${params.length} OR u.phone ILIKE $${params.length} OR COALESCE(u.first_name, '') ILIKE $${params.length})`,
        );
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(
        db,
        `SELECT count(*)::int AS c FROM payments p JOIN users u ON u.id = p.user_id JOIN groups g ON g.id = p.group_id ${where}`,
        params,
      );
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT p.*, u.phone AS user_phone, u.first_name, u.last_name, g.name AS group_name,
           (SELECT count(*)::int FROM payment_items pi WHERE pi.payment_id = p.id) AS items_count
         FROM payments p JOIN users u ON u.id = p.user_id JOIN groups g ON g.id = p.group_id
         ${where}
         ORDER BY p.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          payments: rows.rows.map((p: any) => ({
            id: p.id,
            reference: p.internal_reference,
            providerReference: p.provider_reference,
            provider: p.provider,
            operator: p.operator,
            phoneMasked: maskPhone(p.phone),
            amount: Number(p.amount),
            providerFee: Number(p.provider_fee),
            platformFee: Number(p.platform_fee),
            totalDebited: Number(p.total_debited),
            currency: p.currency,
            status: p.status,
            providerStatus: p.provider_status,
            failureReason: p.failure_reason,
            itemsCount: p.items_count ?? 0,
            user: { id: p.user_id, phone: p.user_phone, firstName: p.first_name, lastName: p.last_name },
            groupId: p.group_id,
            groupName: p.group_name,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  router.get(
    '/payments/:paymentId',
    validate({ params: z.object({ paymentId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const payment = await queryOne<any>(db, 'SELECT * FROM payments WHERE id = $1', [req.params.paymentId]);
      if (!payment) throw notFound('PAYMENT_NOT_FOUND', 'Paiement introuvable.');
      const detail = await serializePayment(db, payment);
      const user = await queryOne<any>(db, 'SELECT id, phone, first_name, last_name, status FROM users WHERE id = $1', [payment.user_id]);
      const audit = await query<any>(
        db,
        `SELECT id, action, new_value, created_at FROM audit_logs WHERE entity_type = 'payment' AND entity_id = $1 ORDER BY created_at DESC LIMIT 20`,
        [payment.id],
      );
      send(res, {
        payment: detail,
        user: user ? { id: user.id, phone: user.phone, firstName: user.first_name, lastName: user.last_name, status: user.status } : null,
        audit: audit.rows.map((a: any) => ({ id: a.id, action: a.action, newValue: a.new_value, createdAt: a.created_at })),
      });
    }),
  );

  router.post(
    '/payments/:paymentId/verify',
    validate({ params: z.object({ paymentId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await verifyPayment(deps, auth.id, req.params.paymentId, { isAdmin: true });
      await writeAudit(db, {
        actorId: auth.id,
        action: 'ADMIN_PAYMENT_VERIFIED',
        entityType: 'payment',
        entityId: req.params.paymentId,
        newValue: { status: result.payment.status },
      });
      send(res, result);
    }),
  );

  // ---------------------------------------------------------------------------
  // Payouts
  // ---------------------------------------------------------------------------
  router.get(
    '/payouts',
    validate({
      query: paginationQuerySchema.extend({
        status: z.enum(['CREATED', 'INITIATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'REVERSED', 'VERIFICATION_REQUIRED']).optional(),
        search: z.string().trim().max(100).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.status) {
        params.push(q.status);
        conds.push(`po.status = $${params.length}`);
      }
      if (q.search) {
        params.push(likeParam(q.search));
        conds.push(
          `(po.internal_reference ILIKE $${params.length} OR COALESCE(po.provider_reference, '') ILIKE $${params.length} OR COALESCE(po.phone, '') ILIKE $${params.length} OR u.phone ILIKE $${params.length} OR COALESCE(u.first_name, '') ILIKE $${params.length})`,
        );
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(
        db,
        `SELECT count(*)::int AS c FROM payouts po JOIN users u ON u.id = po.beneficiary_user_id JOIN groups g ON g.id = po.group_id ${where}`,
        params,
      );
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT po.*, u.phone AS beneficiary_phone, u.first_name, u.last_name, g.name AS group_name, t.turn_number
         FROM payouts po JOIN users u ON u.id = po.beneficiary_user_id
         JOIN groups g ON g.id = po.group_id LEFT JOIN turns t ON t.id = po.turn_id
         ${where}
         ORDER BY po.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          payouts: rows.rows.map((p: any) => ({
            id: p.id,
            reference: p.internal_reference,
            providerReference: p.provider_reference,
            provider: p.provider,
            operator: p.operator,
            phoneMasked: p.phone ? maskPhone(p.phone) : null,
            amount: Number(p.amount),
            providerFee: Number(p.provider_fee),
            currency: p.currency,
            status: p.status,
            providerStatus: p.provider_status,
            failureReason: p.failure_reason,
            beneficiary: { id: p.beneficiary_user_id, phone: p.beneficiary_phone, firstName: p.first_name, lastName: p.last_name },
            groupId: p.group_id,
            groupName: p.group_name,
            turnId: p.turn_id,
            turnNumber: p.turn_number,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  router.get(
    '/payouts/:payoutId',
    validate({ params: z.object({ payoutId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const payout = await queryOne<any>(db, 'SELECT * FROM payouts WHERE id = $1', [req.params.payoutId]);
      if (!payout) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
      const detail = await serializePayout(db, payout);
      const beneficiary = await queryOne<any>(db, 'SELECT id, phone, first_name, last_name, status FROM users WHERE id = $1', [
        payout.beneficiary_user_id,
      ]);
      const audit = await query<any>(
        db,
        `SELECT id, action, new_value, created_at FROM audit_logs WHERE entity_type = 'payout' AND entity_id = $1 ORDER BY created_at DESC LIMIT 20`,
        [payout.id],
      );
      send(res, {
        payout: detail,
        beneficiary: beneficiary
          ? { id: beneficiary.id, phone: beneficiary.phone, firstName: beneficiary.first_name, lastName: beneficiary.last_name, status: beneficiary.status }
          : null,
        audit: audit.rows.map((a: any) => ({ id: a.id, action: a.action, newValue: a.new_value, createdAt: a.created_at })),
      });
    }),
  );

  router.post(
    '/payouts/:payoutId/verify',
    validate({ params: z.object({ payoutId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const payout = await queryOne<any>(db, 'SELECT * FROM payouts WHERE id = $1', [req.params.payoutId]);
      if (!payout) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
      if (payout.status === 'SUCCEEDED' || !['PENDING', 'INITIATED'].includes(payout.status)) {
        send(res, { payout: await serializePayout(db, payout), checked: false });
        return;
      }
      let result;
      try {
        result = await paymentProvider.getTransactionStatus(payout.internal_reference);
      } catch {
        throw badGateway('PAYMENT_PROVIDER_UNAVAILABLE', 'Impossible de vérifier le statut pour le moment. Réessaie dans un instant.');
      }
      await applyPayoutOutcome(db, env, payout.id, {
        status: result.status,
        providerStatus: result.providerStatus,
        providerReference: result.providerReference,
        failureReason: result.failureReason,
      });
      await writeAudit(db, {
        actorId: auth.id,
        action: 'ADMIN_PAYOUT_VERIFIED',
        entityType: 'payout',
        entityId: payout.id,
        newValue: { providerStatus: result.status },
      });
      const updated = await queryOne<any>(db, 'SELECT * FROM payouts WHERE id = $1', [payout.id]);
      send(res, { payout: await serializePayout(db, updated), checked: true });
    }),
  );

  // ---------------------------------------------------------------------------
  // Webhooks
  // ---------------------------------------------------------------------------
  router.get(
    '/webhooks',
    validate({
      query: paginationQuerySchema.extend({
        provider: z.string().trim().max(50).optional(),
        result: z.enum(['matched', 'not_found', 'unprocessed']).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.provider) {
        params.push(q.provider);
        conds.push(`provider = $${params.length}`);
      }
      if (q.result === 'matched') conds.push(`processing_result IS NOT NULL AND processing_result <> 'NOT_FOUND'`);
      if (q.result === 'not_found') conds.push(`processing_result = 'NOT_FOUND'`);
      if (q.result === 'unprocessed') conds.push(`processed_at IS NULL`);
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(db, `SELECT count(*)::int AS c FROM webhook_events ${where}`, params);
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT * FROM webhook_events ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          webhooks: rows.rows.map((w: any) => ({
            id: w.id,
            provider: w.provider,
            eventId: w.event_id,
            eventType: w.event_type,
            payload: w.payload,
            processedAt: w.processed_at,
            processingResult: w.processing_result,
            createdAt: w.created_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  // ---------------------------------------------------------------------------
  // Complaints
  // ---------------------------------------------------------------------------
  router.get(
    '/complaints',
    validate({
      query: paginationQuerySchema.extend({
        status: z.enum(COMPLAINT_STATUSES).optional(),
        category: z
          .enum([
            'PAYMENT_NOT_RECOGNIZED',
            'DOUBLE_CHARGE',
            'PAYOUT_NOT_RECEIVED',
            'WRONG_AMOUNT',
            'WRONG_HEAD',
            'WRONG_TURN_ORDER',
            'GROUP_ACCESS',
            'OTHER',
          ])
          .optional(),
        search: z.string().trim().max(100).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.status) {
        params.push(q.status);
        conds.push(`c.status = $${params.length}`);
      }
      if (q.category) {
        params.push(q.category);
        conds.push(`c.category = $${params.length}`);
      }
      if (q.search) {
        params.push(likeParam(q.search));
        conds.push(
          `(c.reference ILIKE $${params.length} OR c.description ILIKE $${params.length} OR u.phone ILIKE $${params.length} OR COALESCE(u.first_name, '') ILIKE $${params.length})`,
        );
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(
        db,
        `SELECT count(*)::int AS c FROM complaints c JOIN users u ON u.id = c.user_id ${where}`,
        params,
      );
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT c.*, u.phone AS user_phone, u.first_name, u.last_name, g.name AS group_name
         FROM complaints c JOIN users u ON u.id = c.user_id LEFT JOIN groups g ON g.id = c.group_id
         ${where}
         ORDER BY c.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          complaints: rows.rows.map((c: any) => ({
            id: c.id,
            reference: c.reference,
            userId: c.user_id,
            groupId: c.group_id,
            groupName: c.group_name,
            paymentId: c.payment_id,
            payoutId: c.payout_id,
            category: c.category,
            description: c.description,
            status: c.status,
            resolution: c.resolution,
            user: { id: c.user_id, phone: c.user_phone, firstName: c.first_name, lastName: c.last_name },
            createdAt: c.created_at,
            updatedAt: c.updated_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  router.get(
    '/complaints/:complaintId',
    validate({ params: z.object({ complaintId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const c = await queryOne<any>(
        db,
        `SELECT c.*, u.phone AS user_phone, u.first_name, u.last_name, g.name AS group_name
         FROM complaints c JOIN users u ON u.id = c.user_id LEFT JOIN groups g ON g.id = c.group_id
         WHERE c.id = $1`,
        [req.params.complaintId],
      );
      if (!c) throw notFound('COMPLAINT_NOT_FOUND', 'Réclamation introuvable.');
      const events = await query<any>(
        db,
        `SELECT ce.*, u.first_name AS actor_first_name, u.last_name AS actor_last_name
         FROM complaint_events ce LEFT JOIN users u ON u.id = ce.actor_id
         WHERE ce.complaint_id = $1 ORDER BY ce.created_at ASC`,
        [c.id],
      );
      send(res, {
        complaint: {
          id: c.id,
          reference: c.reference,
          userId: c.user_id,
          groupId: c.group_id,
          groupName: c.group_name,
          paymentId: c.payment_id,
          payoutId: c.payout_id,
          category: c.category,
          description: c.description,
          status: c.status,
          resolution: c.resolution,
          user: { id: c.user_id, phone: c.user_phone, firstName: c.first_name, lastName: c.last_name },
          createdAt: c.created_at,
          updatedAt: c.updated_at,
        },
        events: events.rows.map((e: any) => ({
          id: e.id,
          status: e.status,
          note: e.note,
          actorFirstName: e.actor_first_name,
          actorLastName: e.actor_last_name,
          createdAt: e.created_at,
        })),
      });
    }),
  );

  router.patch(
    '/complaints/:complaintId',
    validate({
      params: z.object({ complaintId: uuidSchema }),
      body: z
        .object({
          status: z.enum(COMPLAINT_STATUSES).optional(),
          note: z.string().trim().max(2000).optional(),
          resolution: z.string().trim().max(2000).nullable().optional(),
        })
        .refine((v) => v.status !== undefined || v.note !== undefined || v.resolution !== undefined, {
          message: 'Aucune modification fournie.',
        }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { status, note, resolution } = req.body;
      await db.tx(async (tx) => {
        const complaint = await queryOne<any>(tx, 'SELECT * FROM complaints WHERE id = $1 FOR UPDATE', [req.params.complaintId]);
        if (!complaint) throw notFound('COMPLAINT_NOT_FOUND', 'Réclamation introuvable.');
        const newStatus = status ?? complaint.status;
        const newResolution = resolution !== undefined ? resolution : complaint.resolution;
        if (newStatus === 'RESOLVED' && !newResolution) {
          throw badRequest('RESOLUTION_REQUIRED', 'Indique la résolution pour clôturer la réclamation.');
        }
        if (newStatus === 'REJECTED' && !newResolution) {
          throw badRequest('RESOLUTION_REQUIRED', 'Indique le motif de rejet de la réclamation.');
        }
        await tx.query(
          'UPDATE complaints SET status = $2, resolution = $3, updated_at = now() WHERE id = $1',
          [complaint.id, newStatus, newResolution ?? null],
        );
        await tx.query(
          'INSERT INTO complaint_events (id, complaint_id, actor_id, status, note) VALUES ($1, $2, $3, $4, $5)',
          [newId(), complaint.id, auth.id, newStatus, note ?? (status ? `Statut : ${newStatus}` : 'Note ajoutée')],
        );
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'ADMIN_COMPLAINT_UPDATED',
          entityType: 'complaint',
          entityId: complaint.id,
          oldValue: { status: complaint.status, resolution: complaint.resolution },
          newValue: { status: newStatus, resolution: newResolution ?? null },
        });
        if (status !== undefined && newStatus !== complaint.status) {
          await notify(tx, env, {
            userId: complaint.user_id,
            type: 'COMPLAINT_UPDATED',
            title: 'Mise à jour de ta réclamation',
            message: `Ta réclamation ${complaint.reference} est maintenant : ${newStatus}.${newResolution ? ` ${newResolution}` : ''}`,
            titleEn: 'Your complaint was updated',
            messageEn: `Your complaint ${complaint.reference} is now: ${newStatus}.${newResolution ? ` ${newResolution}` : ''}`,
            data: { complaintId: complaint.id },
            dedupeKey: `complaint:${complaint.id}:${newStatus}:${Date.now()}`,
          });
        }
      });
      const updated = await queryOne<any>(db, 'SELECT * FROM complaints WHERE id = $1', [req.params.complaintId]);
      send(res, {
        complaint: {
          id: updated.id,
          reference: updated.reference,
          status: updated.status,
          resolution: updated.resolution,
          updatedAt: updated.updated_at,
        },
      });
    }),
  );

  // ---------------------------------------------------------------------------
  // Audit logs
  // ---------------------------------------------------------------------------
  router.get(
    '/audit-logs',
    validate({
      query: paginationQuerySchema.extend({
        action: z.string().trim().max(100).optional(),
        entityType: z.string().trim().max(50).optional(),
        actorId: uuidSchema.optional(),
        search: z.string().trim().max(100).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const paging = parsePagination(req.query as any);
      const q = req.query as any;
      const params: unknown[] = [];
      const conds: string[] = [];
      if (q.action) {
        params.push(likeParam(q.action));
        conds.push(`a.action ILIKE $${params.length}`);
      }
      if (q.entityType) {
        params.push(q.entityType);
        conds.push(`a.entity_type = $${params.length}`);
      }
      if (q.actorId) {
        params.push(q.actorId);
        conds.push(`a.actor_id = $${params.length}`);
      }
      if (q.search) {
        params.push(likeParam(q.search));
        conds.push(
          `(a.action ILIKE $${params.length} OR COALESCE(a.entity_id, '') ILIKE $${params.length} OR COALESCE(u.phone, '') ILIKE $${params.length} OR COALESCE(u.first_name, '') ILIKE $${params.length})`,
        );
      }
      const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
      const total = await queryOne<{ c: number }>(db, `SELECT count(*)::int AS c FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id ${where}`, params);
      params.push(paging.limit, paging.offset);
      const rows = await query<any>(
        db,
        `SELECT a.*, u.phone AS actor_phone, u.first_name AS actor_first_name, u.last_name AS actor_last_name
         FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
         ${where}
         ORDER BY a.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      );
      send(
        res,
        {
          logs: rows.rows.map((a: any) => ({
            id: a.id,
            actorId: a.actor_id,
            actorPhone: a.actor_phone,
            actorFirstName: a.actor_first_name,
            actorLastName: a.actor_last_name,
            action: a.action,
            entityType: a.entity_type,
            entityId: a.entity_id,
            oldValue: a.old_value,
            newValue: a.new_value,
            reason: a.reason,
            createdAt: a.created_at,
          })),
        },
        200,
        pageMeta(paging, total?.c ?? 0),
      );
    }),
  );

  return router;
}

import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addGroupEvent, notify, toDateString, writeAudit } from '../../shared/events';
import { badRequest, conflict, notFound } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { newId, shuffle } from '../../shared/ids';
import { amountFcfaSchema, dateOnlySchema, frequencySchema, uuidSchema } from '../../shared/schemas';
import { formatDateOnly, periodDates, todayDateString, type Frequency } from '../../shared/schedule';
import { getTurnsWithDetails } from '../groups/detail';
import {
  getCycleOr404,
  getLatestCycle,
  getLiveCycle,
  recalcTotalHeads,
  serializeCycle,
  type CycleRow,
} from '../groups/service';
import { getGroupOr404, requireGroupMember, requireGroupOwner } from '../permissions';

const cycleParams = z.object({ cycleId: uuidSchema });
const groupParams = z.object({ groupId: uuidSchema });

async function requireCycleMember(db: any, cycleId: string, userId: string) {
  const cycle = await getCycleOr404(db, cycleId);
  const { group, membership } = await requireGroupMember(db, cycle.group_id, userId);
  return { cycle, group, membership };
}

export function createCyclesRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db, env } = deps;
  const router = Router();
  router.use(requireAuth);

  // --- List cycles of a group (member) ---
  router.get(
    '/groups/:groupId/cycles',
    validate({ params: groupParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupMember(db, req.params.groupId, auth.id);
      const rows = await db.query<any>(
        `SELECT c.*,
           (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id) AS turns_count,
           (SELECT count(*)::int FROM turns t WHERE t.cycle_id = c.id AND t.status = 'PAID') AS paid_turns
         FROM cycles c WHERE c.group_id = $1 ORDER BY c.cycle_number DESC`,
        [group.id],
      );
      send(res, {
        cycles: rows.rows.map((c: any) => ({
          ...serializeCycle(c as CycleRow),
          progress: {
            paidTurns: c.paid_turns,
            totalTurns: c.turns_count,
            percent: c.turns_count > 0 ? Math.round((c.paid_turns / c.turns_count) * 100) : 0,
          },
        })),
      });
    }),
  );

  // --- Create the next cycle (owner, after the previous cycle is completed) ---
  router.post(
    '/groups/:groupId/cycles',
    validate({
      params: groupParams,
      body: z.object({
        contributionAmountPerHead: amountFcfaSchema.optional(),
        frequency: frequencySchema.optional(),
        startDate: dateOnlySchema.optional(),
        lateRule: z.string().trim().max(500).nullable().optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupOwner(db, req.params.groupId, auth.id);
      if (group.status === 'SUSPENDED') throw conflict('GROUP_SUSPENDED', 'Ce groupe est suspendu.');
      const body = req.body;
      if (body.startDate && body.startDate < todayDateString()) {
        throw badRequest('START_DATE_PAST', 'La date de début ne peut pas être passée.');
      }
      const result = await db.tx(async (tx) => {
        const live = await getLiveCycle(tx, group.id);
        if (live) throw conflict('CYCLE_IN_PROGRESS', 'Un cycle est déjà en cours ou en préparation dans ce groupe.');
        const prev = await getLatestCycle(tx, group.id);
        const amount = body.contributionAmountPerHead ?? (prev ? Number(prev.contribution_amount_per_head) : undefined);
        const frequency = body.frequency ?? (prev ? prev.frequency : undefined);
        if (!amount || !frequency) {
          throw badRequest('CYCLE_CONDITIONS_INCOMPLETE', 'Indique le montant par tête et la fréquence du nouveau cycle.');
        }
        const cycleId = newId();
        const cycleNumber = prev?.cycle_number ?? 0;
        const lateRule = body.lateRule !== undefined ? body.lateRule : prev?.late_rule ?? null;
        const inserted = await tx.query<CycleRow>(
          `INSERT INTO cycles (id, group_id, cycle_number, contribution_amount_per_head, frequency, start_date, late_rule, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'DRAFT') RETURNING *`,
          [cycleId, group.id, cycleNumber + 1, amount, frequency, body.startDate ?? null, lateRule],
        );
        // Copy members' heads from the previous cycle so the owner only adjusts them.
        const members = await tx.query<any>(
          `SELECT id FROM group_members WHERE group_id = $1 AND status = 'ACTIVE'`,
          [group.id],
        );
        for (const member of members.rows) {
          let headCount = 1;
          if (prev) {
            const prevHeads = await tx.query<{ c: number }>(
              `SELECT count(*)::int AS c FROM heads WHERE cycle_id = $1 AND group_member_id = $2 AND status = 'ACTIVE'`,
              [prev.id, member.id],
            );
            headCount = Math.max(prevHeads.rows[0]?.c ?? 0, 1);
          }
          for (let i = 1; i <= headCount; i += 1) {
            await tx.query(
              `INSERT INTO heads (id, cycle_id, group_member_id, head_number, status) VALUES ($1, $2, $3, $4, 'ACTIVE')`,
              [newId(), cycleId, member.id, i],
            );
          }
        }
        await recalcTotalHeads(tx, cycleId);
        await tx.query(`UPDATE groups SET status = 'DRAFT', updated_at = now() WHERE id = $1`, [group.id]);
        await addGroupEvent(tx, {
          groupId: group.id,
          cycleId,
          actorId: auth.id,
          type: 'NEW_CYCLE',
          message: `Préparation du cycle ${cycleNumber + 1}.`,
          messageEn: `Preparing cycle ${cycleNumber + 1}.`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'CYCLE_CREATED',
          entityType: 'cycle',
          entityId: cycleId,
          newValue: { cycleNumber: cycleNumber + 1, amount, frequency, lateRule },
        });
        const updated = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1', [cycleId]);
        void inserted;
        return updated.rows[0];
      });
      send(res, { cycle: serializeCycle(result) }, 201);
    }),
  );

  // --- Cycle detail (member) ---
  router.get(
    '/cycles/:cycleId',
    validate({ params: cycleParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { cycle } = await requireCycleMember(db, req.params.cycleId, auth.id);
      const turns = await getTurnsWithDetails(db, cycle.id);
      const periods = await db.query<any>(
        `SELECT cp.*,
           (SELECT COALESCE(sum(c.expected_amount), 0)::int FROM contributions c WHERE c.contribution_period_id = cp.id) AS expected_total,
           (SELECT COALESCE(sum(c.confirmed_amount), 0)::int FROM contributions c WHERE c.contribution_period_id = cp.id) AS confirmed_total,
           (SELECT count(DISTINCT c.user_id)::int FROM contributions c WHERE c.contribution_period_id = cp.id) AS contributors_total,
           (SELECT count(DISTINCT c.user_id)::int FROM contributions c WHERE c.contribution_period_id = cp.id AND c.status = 'PAID') AS contributors_paid
         FROM contribution_periods cp WHERE cp.cycle_id = $1 ORDER BY cp.period_number ASC`,
        [cycle.id],
      );
      const participants = await db.query<any>(
        `SELECT cp.group_member_id, cp.user_id, cp.status, cp.responded_at, u.first_name, u.last_name,
           (SELECT count(*)::int FROM heads h WHERE h.cycle_id = cp.cycle_id AND h.group_member_id = cp.group_member_id AND h.status = 'ACTIVE') AS heads
         FROM cycle_participants cp JOIN users u ON u.id = cp.user_id
         WHERE cp.cycle_id = $1 ORDER BY u.first_name ASC`,
        [cycle.id],
      );
      send(res, {
        cycle: {
          ...serializeCycle(cycle),
          progress: {
            paidTurns: turns.filter((t) => t.status === 'PAID').length,
            totalTurns: turns.length,
            percent: turns.length > 0 ? Math.round((turns.filter((t) => t.status === 'PAID').length / turns.length) * 100) : 0,
          },
        },
        turns,
        periods: periods.rows.map((p: any) => ({
          id: p.id,
          periodNumber: p.period_number,
          dueDate: toDateString(p.due_date),
          status: p.status,
          expectedTotal: p.expected_total,
          confirmedTotal: p.confirmed_total,
          contributorsTotal: p.contributors_total,
          contributorsPaid: p.contributors_paid,
        })),
        participants: participants.rows.map((p: any) => ({
          groupMemberId: p.group_member_id,
          userId: p.user_id,
          firstName: p.first_name,
          lastName: p.last_name,
          heads: p.heads,
          status: p.status,
          respondedAt: p.responded_at,
        })),
      });
    }),
  );

  // --- Turn order: manual or random draw (owner, draft cycle only) ---
  router.post(
    '/cycles/:cycleId/turn-order',
    validate({
      params: cycleParams,
      body: z
        .object({
          mode: z.enum(['MANUAL', 'RANDOM']),
          headIds: z.array(uuidSchema).max(200).optional(),
        })
        .refine((v) => v.mode !== 'MANUAL' || (Array.isArray(v.headIds) && v.headIds.length > 0), {
          message: 'headIds est requis en mode MANUAL.',
        }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const cycle = await getCycleOr404(db, req.params.cycleId);
      const { group } = await requireGroupOwner(db, cycle.group_id, auth.id);
      if (cycle.status !== 'DRAFT') {
        throw conflict('CYCLE_LOCKED', 'L’ordre des bénéficiaires est verrouillé une fois le cycle proposé.');
      }
      await db.tx(async (tx) => {
        const fresh = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 FOR UPDATE', [cycle.id]);
        if (fresh.rows[0].status !== 'DRAFT') {
          throw conflict('CYCLE_LOCKED', 'L’ordre des bénéficiaires est verrouillé.');
        }
        const heads = await tx.query<any>(
          `SELECT h.id, h.group_member_id, gm.user_id
           FROM heads h JOIN group_members gm ON gm.id = h.group_member_id
           WHERE h.cycle_id = $1 AND h.status = 'ACTIVE'`,
          [cycle.id],
        );
        const headById = new Map<string, any>(heads.rows.map((h: any) => [h.id, h]));
        let ordered: any[];
        if (req.body.mode === 'MANUAL') {
          const ids: string[] = req.body.headIds;
          if (new Set(ids).size !== ids.length || ids.length !== headById.size || !ids.every((id) => headById.has(id))) {
            throw badRequest(
              'INVALID_TURN_ORDER',
              'L’ordre doit contenir chaque tête du cycle une seule fois.',
              { expected: headById.size, received: ids.length },
            );
          }
          ordered = ids.map((id) => headById.get(id));
        } else {
          if (headById.size === 0) throw badRequest('NO_HEADS', 'Attribue d’abord les têtes du cycle.');
          ordered = shuffle(heads.rows);
        }
        await tx.query('DELETE FROM turns WHERE cycle_id = $1', [cycle.id]);
        for (let i = 0; i < ordered.length; i += 1) {
          const head = ordered[i];
          await tx.query(
            `INSERT INTO turns (id, cycle_id, head_id, turn_number, beneficiary_user_id, status)
             VALUES ($1, $2, $3, $4, $5, 'UPCOMING')`,
            [newId(), cycle.id, head.id, i + 1, head.user_id],
          );
        }
        const totalHeads = await recalcTotalHeads(tx, cycle.id);
        await addGroupEvent(tx, {
          groupId: group.id,
          cycleId: cycle.id,
          actorId: auth.id,
          type: 'TURN_ORDER_SET',
          message:
            req.body.mode === 'RANDOM'
              ? `Ordre des bénéficiaires défini par tirage au sort (${totalHeads} tours).`
              : `Ordre des bénéficiaires défini manuellement (${totalHeads} tours).`,
          messageEn:
            req.body.mode === 'RANDOM'
              ? `Beneficiary order set randomly (${totalHeads} rounds).`
              : `Beneficiary order set manually (${totalHeads} rounds).`,
          metadata: { mode: req.body.mode, order: ordered.map((h) => h.id) },
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'TURN_ORDER_SET',
          entityType: 'cycle',
          entityId: cycle.id,
          newValue: { mode: req.body.mode, headIds: ordered.map((h) => h.id) },
        });
      });
      send(res, { turns: await getTurnsWithDetails(db, cycle.id) });
    }),
  );

  // --- Validate: owner proposes (DRAFT -> PENDING_VALIDATION); members confirm their participation ---
  router.post(
    '/cycles/:cycleId/validate',
    validate({ params: cycleParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const cycle = await getCycleOr404(db, req.params.cycleId);
      const { group, membership } = await requireGroupMember(db, cycle.group_id, auth.id);

      const outcome = await db.tx(async (tx) => {
        const fresh = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 FOR UPDATE', [cycle.id]);
        const current = fresh.rows[0];
        if (current.status === 'DRAFT') {
          if (membership.role !== 'OWNER') {
            throw conflict('CYCLE_NOT_PROPOSED', 'Le responsable n’a pas encore proposé les conditions du cycle.');
          }
          if (!current.start_date) throw badRequest('START_DATE_REQUIRED', 'Indique une date de début avant de proposer le cycle.');
          if (current.start_date instanceof Date && formatDateOnly(current.start_date) < todayDateString()) {
            throw badRequest('START_DATE_PAST', 'La date de début ne peut pas être passée.');
          }
          const members = await tx.query<any>(
            `SELECT gm.id AS membership_id, gm.user_id, gm.role,
               (SELECT count(*)::int FROM heads h WHERE h.cycle_id = $2 AND h.group_member_id = gm.id AND h.status = 'ACTIVE') AS heads
             FROM group_members gm WHERE gm.group_id = $1 AND gm.status = 'ACTIVE'`,
            [group.id, current.id],
          );
          if (members.rows.length < 2) {
            throw badRequest('NOT_ENOUGH_MEMBERS', 'Un groupe doit avoir au moins deux membres pour démarrer.');
          }
          const withoutHeads = members.rows.filter((m: any) => m.heads < 1);
          if (withoutHeads.length > 0) {
            throw badRequest('MEMBER_WITHOUT_HEADS', 'Chaque membre doit avoir au moins une tête.', {
              memberIds: withoutHeads.map((m: any) => m.user_id),
            });
          }
          const turnsCount = await tx.query<{ c: number }>('SELECT count(*)::int AS c FROM turns WHERE cycle_id = $1', [current.id]);
          const totalHeads = await recalcTotalHeads(tx, current.id);
          if ((turnsCount.rows[0]?.c ?? 0) !== totalHeads) {
            throw badRequest('TURN_ORDER_INCOMPLETE', 'Définis l’ordre des bénéficiaires pour toutes les têtes avant de proposer.');
          }
          await tx.query('DELETE FROM cycle_participants WHERE cycle_id = $1', [current.id]);
          for (const member of members.rows) {
            const status = member.role === 'OWNER' ? 'CONFIRMED' : 'PENDING';
            await tx.query(
              `INSERT INTO cycle_participants (id, cycle_id, group_member_id, user_id, status, responded_at)
               VALUES ($1, $2, $3, $4, $5, CASE WHEN $5 = 'CONFIRMED' THEN now() ELSE NULL END)`,
              [newId(), current.id, member.membership_id, member.user_id, status],
            );
          }
          await tx.query(`UPDATE cycles SET status = 'PENDING_VALIDATION', updated_at = now() WHERE id = $1`, [current.id]);
          await tx.query(`UPDATE groups SET status = 'PENDING', updated_at = now() WHERE id = $1`, [group.id]);
          await addGroupEvent(tx, {
            groupId: group.id,
            cycleId: current.id,
            actorId: auth.id,
            type: 'CYCLE_PROPOSED',
            message: 'Le responsable a proposé le cycle aux membres.',
            messageEn: 'The owner proposed the cycle to the members.',
          });
          for (const member of members.rows) {
            if (member.role === 'OWNER') continue;
            await notify(tx, env, {
              userId: member.user_id,
              type: 'CYCLE_PROPOSED',
              title: 'Nouveau cycle à valider',
              message: `Le responsable de « ${group.name} » a proposé les conditions du cycle. Confirme ta participation.`,
              titleEn: 'New cycle to validate',
              messageEn: `The owner of “${group.name}” proposed the cycle conditions. Confirm your participation.`,
              data: { groupId: group.id, cycleId: current.id },
              dedupeKey: `cycle:${current.id}:proposed:${member.user_id}`,
            });
          }
          await writeAudit(tx, {
            actorId: auth.id,
            action: 'CYCLE_PROPOSED',
            entityType: 'cycle',
            entityId: current.id,
            newValue: { totalHeads },
          });
          return { action: 'PROPOSED' as const, status: 'PENDING_VALIDATION' as const };
        }

        if (current.status === 'PENDING_VALIDATION') {
          const participation = await tx.query<any>(
            'SELECT * FROM cycle_participants WHERE cycle_id = $1 AND group_member_id = $2',
            [current.id, membership.id],
          );
          if (participation.rows.length === 0) {
            throw conflict('NOT_PARTICIPANT', 'Tu ne participes pas à ce cycle.');
          }
          if (participation.rows[0].status !== 'CONFIRMED') {
            await tx.query(
              `UPDATE cycle_participants SET status = 'CONFIRMED', responded_at = now() WHERE id = $1`,
              [participation.rows[0].id],
            );
            await addGroupEvent(tx, {
              groupId: group.id,
              cycleId: current.id,
              actorId: auth.id,
              type: 'CYCLE_VALIDATED',
              message: 'Un membre a confirmé sa participation au cycle.',
              messageEn: 'A member confirmed their participation in the cycle.',
            });
          }
          const pending = await tx.query<{ c: number }>(
            `SELECT count(*)::int AS c FROM cycle_participants WHERE cycle_id = $1 AND status <> 'CONFIRMED'`,
            [current.id],
          );
          if ((pending.rows[0]?.c ?? 0) === 0) {
            await tx.query(`UPDATE cycles SET status = 'READY', updated_at = now() WHERE id = $1`, [current.id]);
            await tx.query(`UPDATE groups SET status = 'READY', updated_at = now() WHERE id = $1`, [group.id]);
            await notify(tx, env, {
              userId: group.owner_id,
              type: 'GROUP_READY',
              title: 'Groupe prêt à démarrer',
              message: `Tous les membres de « ${group.name} » ont confirmé. Tu peux démarrer le cycle.`,
              titleEn: 'Group ready to start',
              messageEn: `All members of “${group.name}” confirmed. You can start the cycle.`,
              data: { groupId: group.id, cycleId: current.id },
              dedupeKey: `cycle:${current.id}:ready:${group.owner_id}`,
            });
            return { action: 'CONFIRMED' as const, status: 'READY' as const };
          }
          return { action: 'CONFIRMED' as const, status: 'PENDING_VALIDATION' as const };
        }

        throw conflict('CYCLE_NOT_VALIDATABLE', 'Ce cycle ne peut pas être validé dans son statut actuel.');
      });

      const updated = await getCycleOr404(db, cycle.id);
      send(res, { action: outcome.action, cycle: serializeCycle(updated) });
    }),
  );

  // --- Start cycle: lock parameters, generate periods, contributions and turn dates ---
  router.post(
    '/cycles/:cycleId/start',
    validate({ params: cycleParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const cycle = await getCycleOr404(db, req.params.cycleId);
      const { group } = await requireGroupOwner(db, cycle.group_id, auth.id);
      if (group.status === 'SUSPENDED') throw conflict('GROUP_SUSPENDED', 'Ce groupe est suspendu.');

      await db.tx(async (tx) => {
        const fresh = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 FOR UPDATE', [cycle.id]);
        const current = fresh.rows[0];
        if (current.status === 'ACTIVE') throw conflict('CYCLE_ALREADY_STARTED', 'Ce cycle a déjà démarré.');
        if (current.status !== 'READY') {
          throw conflict('CYCLE_NOT_READY', 'Tous les membres doivent d’abord confirmer leur participation.');
        }
        if (!current.start_date) throw badRequest('START_DATE_REQUIRED', 'La date de début est manquante.');
        const startDate = toDateString(current.start_date)!;
        const totalHeads = await recalcTotalHeads(tx, current.id);
        const heads = await tx.query<any>(
          `SELECT h.id, h.group_member_id, gm.user_id
           FROM heads h JOIN group_members gm ON gm.id = h.group_member_id
           WHERE h.cycle_id = $1 AND h.status = 'ACTIVE' ORDER BY gm.joined_at ASC, h.head_number ASC`,
          [current.id],
        );
        const turns = await tx.query<any>('SELECT * FROM turns WHERE cycle_id = $1 ORDER BY turn_number ASC', [current.id]);
        if (totalHeads === 0 || turns.rows.length !== totalHeads || heads.rows.length !== totalHeads) {
          throw conflict('CYCLE_INCONSISTENT', 'Le nombre de tours doit correspondre au nombre de têtes.');
        }
        const dates = periodDates(startDate, current.frequency as Frequency, totalHeads);
        for (let i = 0; i < totalHeads; i += 1) {
          const periodId = newId();
          await tx.query(
            `INSERT INTO contribution_periods (id, cycle_id, period_number, due_date, status) VALUES ($1, $2, $3, $4, 'OPEN')`,
            [periodId, current.id, i + 1, dates[i]],
          );
          for (const head of heads.rows) {
            await tx.query(
              `INSERT INTO contributions (id, cycle_id, contribution_period_id, head_id, user_id, expected_amount, due_date, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, 'TO_PAY')`,
              [newId(), current.id, periodId, head.id, head.user_id, current.contribution_amount_per_head, dates[i]],
            );
          }
        }
        const turnByNumber = new Map<number, any>(turns.rows.map((t: any) => [t.turn_number, t]));
        for (let i = 0; i < totalHeads; i += 1) {
          const turn = turnByNumber.get(i + 1);
          await tx.query(
            `UPDATE turns SET scheduled_date = $2, status = $3, updated_at = now() WHERE id = $1`,
            [turn.id, dates[i], i === 0 ? 'IN_PROGRESS' : 'UPCOMING'],
          );
        }
        await tx.query(
          `UPDATE cycles SET status = 'ACTIVE', start_date = $2, end_date = $3, updated_at = now() WHERE id = $1`,
          [current.id, startDate, dates[totalHeads - 1]],
        );
        await tx.query(`UPDATE groups SET status = 'ACTIVE', updated_at = now() WHERE id = $1`, [group.id]);
        await addGroupEvent(tx, {
          groupId: group.id,
          cycleId: current.id,
          actorId: auth.id,
          type: 'CYCLE_STARTED',
          message: `Le cycle ${current.cycle_number} a démarré (${totalHeads} tours).`,
          messageEn: `Cycle ${current.cycle_number} started (${totalHeads} rounds).`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'CYCLE_STARTED',
          entityType: 'cycle',
          entityId: current.id,
          newValue: { startDate, endDate: dates[totalHeads - 1], totalHeads, amountPerHead: current.contribution_amount_per_head },
        });
        const memberUsers = new Set<string>(heads.rows.map((h: any) => h.user_id));
        for (const userId of memberUsers) {
          await notify(tx, env, {
            userId,
            type: 'CYCLE_STARTED',
            title: 'Le cycle a démarré',
            message: `Le cycle de « ${group.name} » a démarré. Première échéance : ${dates[0]}.`,
            titleEn: 'The cycle has started',
            messageEn: `The cycle of “${group.name}” has started. First due date: ${dates[0]}.`,
            data: { groupId: group.id, cycleId: current.id },
            dedupeKey: `cycle:${current.id}:started:${userId}`,
          });
        }
      });

      const updated = await getCycleOr404(db, cycle.id);
      const turns = await getTurnsWithDetails(db, cycle.id);
      send(res, { cycle: serializeCycle(updated), turns });
    }),
  );

  // --- Complete cycle (owner, all turns paid) ---
  router.post(
    '/cycles/:cycleId/complete',
    validate({ params: cycleParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const cycle = await getCycleOr404(db, req.params.cycleId);
      const { group } = await requireGroupOwner(db, cycle.group_id, auth.id);
      await db.tx(async (tx) => {
        const fresh = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 FOR UPDATE', [cycle.id]);
        const current = fresh.rows[0];
        if (current.status === 'COMPLETED') throw conflict('CYCLE_ALREADY_COMPLETED', 'Ce cycle est déjà terminé.');
        if (current.status !== 'ACTIVE') throw conflict('CYCLE_NOT_ACTIVE', 'Seul un cycle actif peut être terminé.');
        const unpaid = await tx.query<{ c: number }>(
          `SELECT count(*)::int AS c FROM turns WHERE cycle_id = $1 AND status <> 'PAID'`,
          [current.id],
        );
        if ((unpaid.rows[0]?.c ?? 0) > 0) {
          throw conflict('TURNS_NOT_COMPLETED', 'Tous les tours doivent être versés avant de terminer le cycle.', {
            remainingTurns: unpaid.rows[0]?.c,
          });
        }
        await tx.query(
          `UPDATE cycles SET status = 'COMPLETED', end_date = COALESCE(end_date, CURRENT_DATE), updated_at = now() WHERE id = $1`,
          [current.id],
        );
        await tx.query(`UPDATE groups SET status = 'COMPLETED', updated_at = now() WHERE id = $1`, [group.id]);
        await tx.query(`UPDATE contribution_periods SET status = 'CLOSED' WHERE cycle_id = $1`, [current.id]);
        await addGroupEvent(tx, {
          groupId: group.id,
          cycleId: current.id,
          actorId: auth.id,
          type: 'CYCLE_COMPLETED',
          message: `Le cycle ${current.cycle_number} est terminé.`,
          messageEn: `Cycle ${current.cycle_number} is completed.`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'CYCLE_COMPLETED',
          entityType: 'cycle',
          entityId: current.id,
        });
        const members = await tx.query<any>(
          `SELECT DISTINCT user_id FROM group_members WHERE group_id = $1 AND status = 'ACTIVE'`,
          [group.id],
        );
        for (const m of members.rows) {
          await notify(tx, env, {
            userId: m.user_id,
            type: 'CYCLE_COMPLETED',
            title: 'Cycle terminé',
            message: `Le cycle ${current.cycle_number} de « ${group.name} » est terminé. L’historique reste consultable.`,
            titleEn: 'Cycle completed',
            messageEn: `Cycle ${current.cycle_number} of “${group.name}” is completed. History stays available.`,
            data: { groupId: group.id, cycleId: current.id },
            dedupeKey: `cycle:${current.id}:completed:${m.user_id}`,
          });
        }
      });
      const updated = await getCycleOr404(db, cycle.id);
      send(res, { cycle: serializeCycle(updated) });
    }),
  );

  // --- Turns of a cycle (member) ---
  router.get(
    '/cycles/:cycleId/turns',
    validate({ params: cycleParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { cycle } = await requireCycleMember(db, req.params.cycleId, auth.id);
      send(res, { turns: await getTurnsWithDetails(db, cycle.id) });
    }),
  );

  return router;
}

export { getGroupOr404, notFound };

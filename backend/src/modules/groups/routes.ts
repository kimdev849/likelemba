import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addGroupEvent, notify, writeAudit } from '../../shared/events';
import { badRequest, conflict, notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { amountFcfaSchema, dateOnlySchema, frequencySchema, paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import { formatDateOnly, parseDateOnly } from '../../shared/schedule';
import { acceptInvitation } from '../invitations/service';
import { getActiveMembership, getGroupOr404, requireGroupMember, requireGroupOwner } from '../permissions';
import { findUserById } from '../users/serialize';
import { buildGroupDetail } from './detail';
import {
  getLiveCycle,
  listUserGroups,
  recalcTotalHeads,
  renumberTurns,
  serializeCycle,
} from './service';

const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Le nom doit contenir au moins 2 caractères.').max(80),
  description: z.string().trim().max(500).optional(),
  imageUrl: z.string().url().max(500).optional(),
});

const patchGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    imageUrl: z.string().url().max(500).nullable().optional(),
    contributionAmountPerHead: amountFcfaSchema.optional(),
    frequency: frequencySchema.optional(),
    startDate: dateOnlySchema.optional(),
    lateRule: z.string().trim().max(500).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie.' });

const groupIdParams = z.object({ groupId: uuidSchema });

export function createGroupsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db, env } = deps;
  const router = Router();
  router.use(requireAuth);

  // --- List my groups (with filters: active | pending | completed) ---
  router.get(
    '/',
    validate({
      query: paginationQuerySchema.extend({ filter: z.enum(['active', 'pending', 'completed']).optional() }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const filter = (req.query as any).filter as 'active' | 'pending' | 'completed' | undefined;
      const paging = parsePagination(req.query as any);
      const all = await listUserGroups(db, auth.id, { filter, limit: paging.limit + 1, offset: paging.offset });
      // Fetch one extra row to compute a total without a second heavy query.
      const hasMore = all.length > paging.limit;
      const items = hasMore ? all.slice(0, paging.limit) : all;
      const allCount = (await listUserGroups(db, auth.id, { filter })).length;
      send(res, { groups: items }, 200, pageMeta(paging, allCount));
    }),
  );

  // --- Create a group (status DRAFT) ---
  router.post(
    '/',
    validate({ body: createGroupSchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { name, description, imageUrl } = req.body;
      const group = await db.tx(async (tx) => {
        const groupId = newId();
        const inserted = await tx.query(
          `INSERT INTO groups (id, name, description, image_url, owner_id, status) VALUES ($1, $2, $3, $4, $5, 'DRAFT') RETURNING *`,
          [groupId, name, description ?? null, imageUrl ?? null, auth.id],
        );
        const membershipId = newId();
        await tx.query(
          `INSERT INTO group_members (id, group_id, user_id, role, status) VALUES ($1, $2, $3, 'OWNER', 'ACTIVE')`,
          [membershipId, groupId, auth.id],
        );
        await addGroupEvent(tx, {
          groupId,
          actorId: auth.id,
          type: 'GROUP_CREATED',
          message: `Le groupe « ${name} » a été créé.`,
          messageEn: `Group “${name}” was created.`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'GROUP_CREATED',
          entityType: 'group',
          entityId: groupId,
          newValue: { name },
        });
        return { group: inserted.rows[0] as any, membershipId };
      });
      const detail = await buildGroupDetail(
        db,
        group.group,
        { id: group.membershipId, group_id: group.group.id, user_id: auth.id, role: 'OWNER', status: 'ACTIVE', joined_at: new Date(), left_at: null },
        auth.id,
      );
      send(res, detail, 201);
    }),
  );

  // --- Group detail ---
  router.get(
    '/:groupId',
    validate({ params: groupIdParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group, membership } = await requireGroupMember(db, req.params.groupId, auth.id);
      send(res, await buildGroupDetail(db, group, membership, auth.id));
    }),
  );

  // --- Update group and/or draft cycle conditions (owner only) ---
  router.patch(
    '/:groupId',
    validate({ params: groupIdParams, body: patchGroupSchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group, membership } = await requireGroupOwner(db, req.params.groupId, auth.id);
      if (!['DRAFT', 'PENDING'].includes(group.status)) {
        throw conflict('GROUP_LOCKED', 'Les conditions ne sont plus modifiables dans ce statut.');
      }
      const body = req.body;
      const hasCycleFields =
        body.contributionAmountPerHead !== undefined ||
        body.frequency !== undefined ||
        body.startDate !== undefined ||
        body.lateRule !== undefined;

      await db.tx(async (tx) => {
        if (body.startDate) {
          const today = formatDateOnly(new Date());
          if (body.startDate < today) throw badRequest('START_DATE_PAST', 'La date de début ne peut pas être passée.');
          parseDateOnly(body.startDate);
        }
        if (body.name !== undefined || body.description !== undefined || body.imageUrl !== undefined) {
          await tx.query(
            `UPDATE groups SET
               name = COALESCE($2, name),
               description = CASE WHEN $3::boolean THEN $4 ELSE description END,
               image_url = CASE WHEN $5::boolean THEN $6 ELSE image_url END,
               updated_at = now()
             WHERE id = $1`,
            [
              group.id,
              body.name ?? null,
              body.description !== undefined,
              body.description ?? null,
              body.imageUrl !== undefined,
              body.imageUrl ?? null,
            ],
          );
        }
        if (hasCycleFields) {
          const live = await getLiveCycle(tx, group.id);
          if (!live) {
            if (body.contributionAmountPerHead === undefined || body.frequency === undefined) {
              throw badRequest('CYCLE_CONDITIONS_INCOMPLETE', 'Indique le montant par tête et la fréquence.');
            }
            const cycleId = newId();
            await tx.query(
              `INSERT INTO cycles (id, group_id, cycle_number, contribution_amount_per_head, frequency, start_date, late_rule, status)
               VALUES ($1, $2, 1, $3, $4, $5, $6, 'DRAFT')`,
              [cycleId, group.id, body.contributionAmountPerHead, body.frequency, body.startDate ?? null, body.lateRule ?? null],
            );
            // The creator participates by default with one head (can be adjusted before validation).
            const ownerMembership = await tx.query<{ id: string }>(
              `SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
              [group.id, auth.id],
            );
            if (ownerMembership.rows[0]) {
              await tx.query(
                `INSERT INTO heads (id, cycle_id, group_member_id, head_number, status) VALUES ($1, $2, $3, 1, 'ACTIVE')`,
                [newId(), cycleId, ownerMembership.rows[0].id],
              );
              await recalcTotalHeads(tx, cycleId);
            }
          } else {
            if (live.status !== 'DRAFT') {
              throw conflict('CYCLE_LOCKED', 'Le cycle a déjà été proposé aux membres : les conditions sont verrouillées.');
            }
            await tx.query(
              `UPDATE cycles SET
                 contribution_amount_per_head = COALESCE($2, contribution_amount_per_head),
                 frequency = COALESCE($3, frequency),
                 start_date = COALESCE($4, start_date),
                 late_rule = CASE WHEN $5::boolean THEN $6 ELSE late_rule END,
                 updated_at = now()
               WHERE id = $1`,
              [
                live.id,
                body.contributionAmountPerHead ?? null,
                body.frequency ?? null,
                body.startDate ?? null,
                body.lateRule !== undefined,
                body.lateRule ?? null,
              ],
            );
          }
          await addGroupEvent(tx, {
            groupId: group.id,
            actorId: auth.id,
            type: 'CONDITIONS_CHANGED',
            message: 'Les conditions du groupe ont été mises à jour.',
            messageEn: 'Group conditions were updated.',
          });
        }
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'GROUP_UPDATED',
          entityType: 'group',
          entityId: group.id,
          oldValue: { name: group.name, status: group.status },
          newValue: body,
        });
      });

      const refreshed = await getGroupOr404(db, group.id);
      send(res, await buildGroupDetail(db, refreshed, membership, auth.id));
    }),
  );

  // --- Members list ---
  router.get(
    '/:groupId/members',
    validate({ params: groupIdParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupMember(db, req.params.groupId, auth.id);
      const live = await getLiveCycle(db, group.id);
      const cycle = live ?? (await db.query('SELECT * FROM cycles WHERE group_id = $1 ORDER BY cycle_number DESC LIMIT 1', [group.id])).rows[0];
      const membersRes = await db.query<any>(
        `SELECT gm.id AS membership_id, gm.user_id, gm.role, gm.status, gm.joined_at,
                u.first_name, u.last_name, u.avatar_url,
                (SELECT count(*)::int FROM heads h WHERE h.group_member_id = gm.id AND h.cycle_id = $2 AND h.status = 'ACTIVE') AS heads_count
         FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = $1 AND gm.status <> 'REMOVED'
         ORDER BY (gm.role = 'OWNER') DESC, gm.joined_at ASC`,
        [group.id, cycle?.id ?? null],
      );
      let turnsByUser: Record<string, number[]> = {};
      let participationByMember: Record<string, string> = {};
      if (cycle) {
        const turns = await db.query<any>(
          'SELECT beneficiary_user_id, turn_number FROM turns WHERE cycle_id = $1 ORDER BY turn_number ASC',
          [cycle.id],
        );
        for (const t of turns.rows) {
          const list = turnsByUser[t.beneficiary_user_id] ?? [];
          list.push(t.turn_number);
          turnsByUser[t.beneficiary_user_id] = list;
        }
        const parts = await db.query<any>('SELECT group_member_id, status FROM cycle_participants WHERE cycle_id = $1', [cycle.id]);
        for (const p of parts.rows) participationByMember[p.group_member_id] = p.status;
      }
      const members = membersRes.rows.map((m: any) => ({
        id: m.membership_id,
        userId: m.user_id,
        firstName: m.first_name,
        lastName: m.last_name,
        avatarUrl: m.avatar_url,
        role: m.role,
        status: m.status,
        headsCount: m.heads_count,
        turnNumbers: turnsByUser[m.user_id] ?? [],
        participationStatus: participationByMember[m.membership_id] ?? null,
        joinedAt: m.joined_at,
      }));
      send(res, { members });
    }),
  );

  // --- Group history ---
  router.get(
    '/:groupId/history',
    validate({ params: groupIdParams, query: paginationQuerySchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupMember(db, req.params.groupId, auth.id);
      const paging = parsePagination(req.query as any);
      const total = await db.query<{ c: number }>('SELECT count(*)::int AS c FROM group_events WHERE group_id = $1', [group.id]);
      const rows = await db.query<any>(
        `SELECT e.*, u.first_name AS actor_first_name
         FROM group_events e LEFT JOIN users u ON u.id = e.actor_id
         WHERE e.group_id = $1 ORDER BY e.created_at DESC LIMIT $2 OFFSET $3`,
        [group.id, paging.limit, paging.offset],
      );
      send(
        res,
        {
          events: rows.rows.map((e: any) => ({
            id: e.id,
            groupId: e.group_id,
            cycleId: e.cycle_id,
            actorFirstName: e.actor_first_name,
            type: e.type,
            message: e.message,
            messageEn: e.message_en ?? null,
            metadata: e.metadata,
            createdAt: e.created_at,
          })),
        },
        200,
        pageMeta(paging, total.rows[0]?.c ?? 0),
      );
    }),
  );

  // --- Join with a code (delegates to the invitation flow) ---
  router.post(
    '/:groupId/join',
    validate({
      params: groupIdParams,
      body: z.object({ code: z.string().min(4).max(32), headCount: z.number().int().min(1).max(10).default(1) }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await acceptInvitation(db, env, {
        code: req.body.code,
        userId: auth.id,
        headCount: req.body.headCount,
        groupId: req.params.groupId,
      });
      send(res, result, 201);
    }),
  );

  // --- Leave a group ---
  router.post(
    '/:groupId/leave',
    validate({ params: groupIdParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group, membership } = await requireGroupMember(db, req.params.groupId, auth.id);
      if (membership.role === 'OWNER') {
        throw conflict('OWNER_CANNOT_LEAVE', 'Transfère d’abord le rôle de responsable avant de quitter le groupe.');
      }
      await db.tx(async (tx) => {
        const live = await getLiveCycle(tx, group.id);
        if (live) {
          if (live.status === 'ACTIVE') {
            throw conflict('CYCLE_IN_PROGRESS', 'Impossible de quitter un groupe dont le cycle est en cours.');
          }
          // No money has moved yet: remove the member's heads and turns from the unstarted cycle.
          const heads = await tx.query<{ id: string }>(
            'SELECT id FROM heads WHERE cycle_id = $1 AND group_member_id = $2',
            [live.id, membership.id],
          );
          for (const h of heads.rows) {
            await tx.query('DELETE FROM turns WHERE cycle_id = $1 AND head_id = $2', [live.id, h.id]);
          }
          await tx.query('DELETE FROM heads WHERE cycle_id = $1 AND group_member_id = $2', [live.id, membership.id]);
          await tx.query('DELETE FROM cycle_participants WHERE cycle_id = $1 AND group_member_id = $2', [live.id, membership.id]);
          await renumberTurns(tx, live.id);
          await recalcTotalHeads(tx, live.id);
          if (live.status !== 'DRAFT') {
            await tx.query(`UPDATE cycles SET status = 'DRAFT', updated_at = now() WHERE id = $1`, [live.id]);
          }
        }
        await tx.query(
          `UPDATE group_members SET status = 'LEFT', left_at = now() WHERE id = $1`,
          [membership.id],
        );
        const remaining = await tx.query<{ c: number }>(
          `SELECT count(*)::int AS c FROM group_members WHERE group_id = $1 AND status = 'ACTIVE'`,
          [group.id],
        );
        const newStatus = (remaining.rows[0]?.c ?? 0) > 1 ? 'PENDING' : 'DRAFT';
        if (['DRAFT', 'PENDING', 'READY'].includes(group.status)) {
          await tx.query('UPDATE groups SET status = $2, updated_at = now() WHERE id = $1', [group.id, newStatus]);
        }
        const user = await findUserById(tx, auth.id);
        await addGroupEvent(tx, {
          groupId: group.id,
          actorId: auth.id,
          type: 'MEMBER_LEFT',
          message: `${user?.first_name ?? 'Un membre'} a quitté le groupe.`,
          messageEn: `${user?.first_name ?? 'A member'} left the group.`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'GROUP_MEMBER_LEFT',
          entityType: 'group',
          entityId: group.id,
          oldValue: { membershipStatus: 'ACTIVE' },
          newValue: { membershipStatus: 'LEFT' },
        });
      });
      send(res, { ok: true });
    }),
  );

  // --- Transfer ownership (controlled and recorded) ---
  router.post(
    '/:groupId/transfer-ownership',
    validate({ params: groupIdParams, body: z.object({ userId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group, membership } = await requireGroupOwner(db, req.params.groupId, auth.id);
      if (req.body.userId === auth.id) throw badRequest('ALREADY_OWNER', 'Tu es déjà le responsable.');
      const target = await db.query<{ id: string; status: string }>(
        `SELECT id, status FROM group_members WHERE group_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
        [group.id, req.body.userId],
      );
      if (target.rows.length === 0) throw notFound('MEMBER_NOT_FOUND', 'Ce membre ne fait pas partie du groupe.');
      await db.tx(async (tx) => {
        const targetMember = await tx.query<any>(
          `SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2`,
          [group.id, req.body.userId],
        );
        // Demote the current owner first (single active owner constraint).
        await tx.query(`UPDATE group_members SET role = 'MEMBER' WHERE id = $1`, [membership.id]);
        await tx.query(`UPDATE group_members SET role = 'OWNER' WHERE id = $1`, [targetMember.rows[0].id]);
        await tx.query('UPDATE groups SET owner_id = $2, updated_at = now() WHERE id = $1', [group.id, req.body.userId]);
        await addGroupEvent(tx, {
          groupId: group.id,
          actorId: auth.id,
          type: 'OWNER_CHANGED',
          message: 'Le rôle de responsable a été transféré.',
          messageEn: 'The owner role was transferred.',
          metadata: { previousOwnerId: auth.id, newOwnerId: req.body.userId },
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'GROUP_OWNERSHIP_TRANSFERRED',
          entityType: 'group',
          entityId: group.id,
          oldValue: { ownerId: auth.id },
          newValue: { ownerId: req.body.userId },
          reason: 'Transfer requested by owner',
        });
        await notify(tx, env, {
          userId: req.body.userId,
          type: 'SECURITY_ALERT',
          title: 'Tu es le nouveau responsable',
          message: `Tu es maintenant responsable du groupe « ${group.name} ».`,
          titleEn: 'You are the new owner',
          messageEn: `You are now the owner of the group “${group.name}”.`,
          data: { groupId: group.id },
        });
        await notify(tx, env, {
          userId: auth.id,
          type: 'SECURITY_ALERT',
          title: 'Responsabilité transférée',
          message: `Le rôle de responsable de « ${group.name} » a été transféré.`,
          titleEn: 'Ownership transferred',
          messageEn: `The owner role of “${group.name}” was transferred.`,
          data: { groupId: group.id },
        });
      });
      const refreshed = await getGroupOr404(db, group.id);
      const updatedMembership = await getActiveMembership(db, group.id, auth.id);
      send(res, await buildGroupDetail(db, refreshed, updatedMembership ?? membership, auth.id));
    }),
  );

  return router;
}

export { serializeCycle };

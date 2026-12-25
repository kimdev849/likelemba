import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addGroupEvent, writeAudit } from '../../shared/events';
import { badRequest, conflict, notFound } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { uuidSchema } from '../../shared/schemas';
import { requireGroupMember, requireGroupOwner } from '../permissions';
import { getLiveCycle, getLatestCycle, recalcTotalHeads, renumberTurns, type CycleRow } from '../groups/service';

async function listCycleHeads(q: any, cycleId: string) {
  const res = await q.query(
    `SELECT h.*, gm.user_id, u.first_name, u.last_name, t.turn_number
     FROM heads h
     JOIN group_members gm ON gm.id = h.group_member_id
     JOIN users u ON u.id = gm.user_id
     LEFT JOIN turns t ON t.head_id = h.id AND t.cycle_id = h.cycle_id
     WHERE h.cycle_id = $1
     ORDER BY (gm.role = 'OWNER') DESC, gm.joined_at ASC, h.head_number ASC`,
    [cycleId],
  );
  return res.rows.map((h: any) => ({
    id: h.id,
    cycleId: h.cycle_id,
    groupMemberId: h.group_member_id,
    userId: h.user_id,
    memberFirstName: h.first_name,
    memberLastName: h.last_name,
    headNumber: h.head_number,
    status: h.status,
    turnNumber: h.turn_number ?? null,
  }));
}

function requireDraftCycle(cycle: CycleRow | undefined): CycleRow {
  if (!cycle) throw conflict('NO_CYCLE', 'Définis d’abord les conditions du cycle.');
  if (cycle.status !== 'DRAFT') {
    throw conflict('CYCLE_LOCKED', 'Le cycle est verrouillé : les têtes ne peuvent plus être modifiées.');
  }
  return cycle;
}

export function createHeadsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  // GET /groups/:groupId/heads?cycleId=... (member)
  router.get(
    '/groups/:groupId/heads',
    validate({
      params: z.object({ groupId: uuidSchema }),
      query: z.object({ cycleId: uuidSchema.optional() }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupMember(db, req.params.groupId, auth.id);
      let cycle: CycleRow | undefined;
      if ((req.query as any).cycleId) {
        cycle = (await db.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 AND group_id = $2', [(req.query as any).cycleId, group.id])).rows[0];
        if (!cycle) throw notFound('CYCLE_NOT_FOUND', 'Cycle introuvable.');
      } else {
        cycle = (await getLiveCycle(db, group.id)) ?? (await getLatestCycle(db, group.id));
      }
      if (!cycle) {
        send(res, { heads: [], totalHeads: 0, cycle: null });
        return;
      }
      send(res, { heads: await listCycleHeads(db, cycle.id), totalHeads: cycle.total_heads, cycleId: cycle.id });
    }),
  );

  // POST /groups/:groupId/heads { groupMemberId, count } (owner, draft cycle only)
  router.post(
    '/groups/:groupId/heads',
    validate({
      params: z.object({ groupId: uuidSchema }),
      body: z.object({
        groupMemberId: uuidSchema.optional(),
        count: z.number().int().min(1).max(10).default(1),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group, membership } = await requireGroupOwner(db, req.params.groupId, auth.id);
      const targetMemberId = req.body.groupMemberId ?? membership.id;
      const target = await db.query<{ id: string; status: string }>(
        `SELECT id, status FROM group_members WHERE id = $1 AND group_id = $2`,
        [targetMemberId, group.id],
      );
      if (target.rows.length === 0 || target.rows[0].status !== 'ACTIVE') {
        throw notFound('MEMBER_NOT_FOUND', 'Ce membre ne fait pas partie du groupe.');
      }
      const result = await db.tx(async (tx) => {
        const live = await getLiveCycle(tx, group.id);
        if (!live) {
          throw conflict('NO_CYCLE', 'Définis d’abord le montant et la fréquence du cycle.');
        }
        const cycle = requireDraftCycle(live);
        const maxRow = await tx.query<{ m: number }>(
          'SELECT COALESCE(max(head_number), 0)::int AS m FROM heads WHERE cycle_id = $1 AND group_member_id = $2',
          [cycle.id, targetMemberId],
        );
        const start = maxRow.rows[0]?.m ?? 0;
        for (let i = 1; i <= req.body.count; i += 1) {
          await tx.query(
            `INSERT INTO heads (id, cycle_id, group_member_id, head_number, status) VALUES ($1, $2, $3, $4, 'ACTIVE')`,
            [newId(), cycle.id, targetMemberId, start + i],
          );
        }
        const totalHeads = await recalcTotalHeads(tx, cycle.id);
        await addGroupEvent(tx, {
          groupId: group.id,
          cycleId: cycle.id,
          actorId: auth.id,
          type: 'HEADS_CHANGED',
          message: `Attribution des têtes mise à jour (total : ${totalHeads}).`,
          messageEn: `Share allocation updated (total: ${totalHeads}).`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'HEADS_ADDED',
          entityType: 'cycle',
          entityId: cycle.id,
          newValue: { groupMemberId: targetMemberId, count: req.body.count, totalHeads },
        });
        return { cycleId: cycle.id, totalHeads };
      });
      send(res, { ...result, heads: await listCycleHeads(db, result.cycleId) }, 201);
    }),
  );

  // PATCH /heads/:headId { status } (owner, draft cycle only)
  router.patch(
    '/heads/:headId',
    validate({
      params: z.object({ headId: uuidSchema }),
      body: z.object({ status: z.enum(['ACTIVE', 'CANCELLED']) }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const head = await db.query<any>('SELECT * FROM heads WHERE id = $1', [req.params.headId]);
      if (head.rows.length === 0) throw notFound('HEAD_NOT_FOUND', 'Tête introuvable.');
      const cycle = await db.query<CycleRow>('SELECT * FROM cycles WHERE id = $1', [head.rows[0].cycle_id]);
      const { group, membership } = await requireGroupOwner(db, cycle.rows[0].group_id, auth.id);
      await db.tx(async (tx) => {
        const fresh = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 FOR UPDATE', [head.rows[0].cycle_id]);
        const locked = requireDraftCycle(fresh.rows[0]);
        if (req.body.status === 'CANCELLED') {
          await tx.query('DELETE FROM turns WHERE cycle_id = $1 AND head_id = $2', [locked.id, req.params.headId]);
          await renumberTurns(tx, locked.id);
        }
        await tx.query('UPDATE heads SET status = $2 WHERE id = $1', [req.params.headId, req.body.status]);
        const totalHeads = await recalcTotalHeads(tx, locked.id);
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'HEAD_UPDATED',
          entityType: 'head',
          entityId: req.params.headId,
          oldValue: { status: head.rows[0].status },
          newValue: { status: req.body.status, totalHeads },
        });
      });
      send(res, { ok: true });
    }),
  );

  // DELETE /heads/:headId (owner, draft cycle only)
  router.delete(
    '/heads/:headId',
    validate({ params: z.object({ headId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const head = await db.query<any>('SELECT * FROM heads WHERE id = $1', [req.params.headId]);
      if (head.rows.length === 0) throw notFound('HEAD_NOT_FOUND', 'Tête introuvable.');
      const cycle = await db.query<CycleRow>('SELECT * FROM cycles WHERE id = $1', [head.rows[0].cycle_id]);
      const { group, membership } = await requireGroupOwner(db, cycle.rows[0].group_id, auth.id);
      const result = await db.tx(async (tx) => {
        const fresh = await tx.query<CycleRow>('SELECT * FROM cycles WHERE id = $1 FOR UPDATE', [head.rows[0].cycle_id]);
        const locked = requireDraftCycle(fresh.rows[0]);
        const contributions = await tx.query('SELECT id FROM contributions WHERE head_id = $1 LIMIT 1', [req.params.headId]);
        if (contributions.rows.length > 0) throw conflict('HEAD_HAS_CONTRIBUTIONS', 'Cette tête a déjà des cotisations.');
        await tx.query('DELETE FROM turns WHERE cycle_id = $1 AND head_id = $2', [locked.id, req.params.headId]);
        await tx.query('DELETE FROM heads WHERE id = $1', [req.params.headId]);
        await renumberTurns(tx, locked.id);
        const totalHeads = await recalcTotalHeads(tx, locked.id);
        await addGroupEvent(tx, {
          groupId: group.id,
          cycleId: locked.id,
          actorId: auth.id,
          type: 'HEADS_CHANGED',
          message: `Une tête a été retirée (total : ${totalHeads}).`,
          messageEn: `A share was removed (total: ${totalHeads}).`,
        });
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'HEAD_DELETED',
          entityType: 'head',
          entityId: req.params.headId,
          oldValue: { head: head.rows[0] },
        });
        return { cycleId: locked.id, totalHeads };
      });
      send(res, { ok: true, ...result });
    }),
  );

  return router;
}

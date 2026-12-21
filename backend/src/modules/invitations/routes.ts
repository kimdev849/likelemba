import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { writeAudit } from '../../shared/events';
import { badRequest, conflict, notFound } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { newId, randomCode } from '../../shared/ids';
import { uuidSchema } from '../../shared/schemas';
import { requireGroupOwner } from '../permissions';
import { acceptInvitation, getInvitationByCode, getInvitationPreview } from './service';

const groupIdParams = z.object({ groupId: uuidSchema });
const codeParams = z.object({ code: z.string().min(4).max(32) });

export function createInvitationsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db, env } = deps;
  const router = Router();
  router.use(requireAuth);

  // --- Create an invitation (owner) ---
  router.post(
    '/groups/:groupId/invitations',
    validate({
      params: groupIdParams,
      body: z.object({
        phone: z.string().min(6).max(25).optional(),
        expiresInHours: z.number().int().min(1).max(720).default(168),
        maxUses: z.number().int().min(1).max(50).default(1),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupOwner(db, req.params.groupId, auth.id);
      if (['ACTIVE', 'COMPLETED', 'ARCHIVED', 'SUSPENDED'].includes(group.status)) {
        throw conflict('GROUP_NOT_JOINABLE', 'Ce groupe n’accepte plus de nouveaux membres.');
      }
      const expiresAt = new Date(Date.now() + req.body.expiresInHours * 3600 * 1000);
      const code = randomCode(8);
      const inserted = await db.query<any>(
        `INSERT INTO invitations (id, group_id, code, invited_by, phone, expires_at, max_uses)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [newId(), group.id, code, auth.id, req.body.phone ?? null, expiresAt.toISOString(), req.body.maxUses],
      );
      await writeAudit(db, {
        actorId: auth.id,
        action: 'INVITATION_CREATED',
        entityType: 'group',
        entityId: group.id,
        newValue: { invitationId: inserted.rows[0].id, maxUses: req.body.maxUses, expiresAt: expiresAt.toISOString() },
      });
      const inv = inserted.rows[0];
      send(res, { invitation: serializeInvitation(inv, env) }, 201);
    }),
  );

  // --- List invitations (owner) ---
  router.get(
    '/groups/:groupId/invitations',
    validate({ params: groupIdParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupOwner(db, req.params.groupId, auth.id);
      const rows = await db.query<any>('SELECT * FROM invitations WHERE group_id = $1 ORDER BY created_at DESC', [group.id]);
      send(res, { invitations: rows.rows.map((row: any) => serializeInvitation(row, env)) });
    }),
  );

  // --- Revoke an invitation (owner) ---
  router.delete(
    '/groups/:groupId/invitations/:invitationId',
    validate({ params: groupIdParams.extend({ invitationId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupOwner(db, req.params.groupId, auth.id);
      const updated = await db.query(
        `UPDATE invitations SET status = 'REVOKED' WHERE id = $1 AND group_id = $2 AND status = 'PENDING' RETURNING id`,
        [req.params.invitationId, group.id],
      );
      if (updated.rows.length === 0) throw notFound('INVITATION_NOT_FOUND', 'Invitation introuvable ou déjà utilisée.');
      await writeAudit(db, {
        actorId: auth.id,
        action: 'INVITATION_REVOKED',
        entityType: 'group',
        entityId: group.id,
        newValue: { invitationId: req.params.invitationId },
      });
      send(res, { ok: true });
    }),
  );

  // --- Preview an invitation (authenticated user, before accepting) ---
  router.get(
    '/invitations/:code',
    validate({ params: codeParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      send(res, { invitation: await getInvitationPreview(db, req.params.code, auth.id) });
    }),
  );

  // --- Accept an invitation ---
  router.post(
    '/invitations/:code/accept',
    validate({
      params: codeParams,
      body: z.object({ headCount: z.number().int().min(1).max(10).default(1) }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await acceptInvitation(db, env, {
        code: req.params.code,
        userId: auth.id,
        headCount: req.body.headCount,
      });
      send(res, result, 201);
    }),
  );

  // --- Decline an invitation ---
  router.post(
    '/invitations/:code/decline',
    validate({ params: codeParams }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const invitation = await getInvitationByCode(db, req.params.code);
      if (!invitation) throw notFound('INVITATION_NOT_FOUND', 'Invitation introuvable.');
      if (invitation.status !== 'PENDING') throw conflict('INVITATION_INVALID', 'Cette invitation n’est plus valide.');
      if (new Date(invitation.expires_at).getTime() < Date.now()) {
        throw conflict('INVITATION_EXPIRED', 'Cette invitation a expiré.');
      }
      if (invitation.invited_by === auth.id) throw badRequest('OWNER_CANNOT_DECLINE', 'Tu ne peux pas refuser ta propre invitation.');
      await db.query(`UPDATE invitations SET status = 'DECLINED' WHERE id = $1`, [invitation.id]);
      await writeAudit(db, {
        actorId: auth.id,
        action: 'INVITATION_DECLINED',
        entityType: 'group',
        entityId: invitation.group_id,
        newValue: { invitationId: invitation.id },
      });
      send(res, { ok: true });
    }),
  );

  return router;
}

function serializeInvitation(row: any, env: { appBaseUrl: string }) {
  return {
    id: row.id,
    groupId: row.group_id,
    code: row.code,
    status: row.status,
    phone: row.phone,
    maxUses: row.max_uses,
    uses: row.uses,
    shareUrl: `${env.appBaseUrl.replace(/\/$/, '')}/invite/${row.code}`,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

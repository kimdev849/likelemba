import type { Env } from '../../config/env';
import type { Db, Queryable } from '../../database/driver';
import { query, queryOne } from '../../database/sql';
import { addGroupEvent, notify, toDateString, writeAudit } from '../../shared/events';
import { conflict, notFound } from '../../shared/errors';
import { newId } from '../../shared/ids';
import { getGroupOr404 } from '../permissions';
import { findUserById } from '../users/serialize';
import { getLiveCycle, recalcTotalHeads } from '../groups/service';

export async function getInvitationByCode(q: Queryable, code: string) {
  return queryOne<any>(q, 'SELECT * FROM invitations WHERE code = $1', [code.trim().toUpperCase()]);
}

export async function isInvitationUsable(invitation: any, groupStatus: string, alreadyMember: boolean): Promise<{ usable: boolean; reason?: string }> {
  if (!invitation) return { usable: false, reason: 'INVITATION_NOT_FOUND' };
  if (invitation.status === 'REVOKED' || invitation.status === 'DECLINED') return { usable: false, reason: 'INVITATION_INVALID' };
  if (invitation.status === 'EXPIRED') return { usable: false, reason: 'INVITATION_EXPIRED' };
  if (invitation.status === 'ACCEPTED' || invitation.uses >= invitation.max_uses) return { usable: false, reason: 'INVITATION_ALREADY_USED' };
  if (new Date(invitation.expires_at).getTime() < Date.now()) return { usable: false, reason: 'INVITATION_EXPIRED' };
  if (['ACTIVE', 'COMPLETED', 'ARCHIVED', 'SUSPENDED'].includes(groupStatus)) return { usable: false, reason: 'GROUP_NOT_JOINABLE' };
  if (alreadyMember) return { usable: false, reason: 'ALREADY_MEMBER' };
  return { usable: true };
}

export async function getInvitationPreview(q: Queryable, code: string, userId: string) {
  const invitation = await getInvitationByCode(q, code);
  if (!invitation) throw notFound('INVITATION_NOT_FOUND', 'Invitation introuvable.');
  const group = await getGroupOr404(q, invitation.group_id);
  const existing = await queryOne<{ status: string }>(
    q,
    'SELECT status FROM group_members WHERE group_id = $1 AND user_id = $2',
    [group.id, userId],
  );
  const alreadyMember = existing?.status === 'ACTIVE';
  const usability = await isInvitationUsable(invitation, group.status, alreadyMember);
  const owner = await findUserById(q, group.owner_id);
  const membersCount = await queryOne<{ c: number }>(
    q,
    `SELECT count(*)::int AS c FROM group_members WHERE group_id = $1 AND status = 'ACTIVE'`,
    [group.id],
  );
  const cycle = await getLiveCycle(q, group.id);
  let conditions: Record<string, unknown> | null = null;
  let members: Array<{ firstName: string | null; heads: number }> = [];
  let turnOrder: Array<{ turnNumber: number; beneficiaryFirstName: string | null; beneficiaryLastName: string | null }> = [];
  if (cycle) {
    conditions = {
      amountPerHead: Number(cycle.contribution_amount_per_head),
      currency: cycle.currency,
      frequency: cycle.frequency,
      startDate: toDateString(cycle.start_date),
      totalHeads: cycle.total_heads,
      lateRule: cycle.late_rule,
    };
    const memberRows = await query<any>(
      q,
      `SELECT u.first_name, count(h.id)::int AS heads
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       LEFT JOIN heads h ON h.group_member_id = gm.id AND h.cycle_id = $2 AND h.status = 'ACTIVE'
       WHERE gm.group_id = $1 AND gm.status = 'ACTIVE'
       GROUP BY gm.id, u.first_name, gm.joined_at
       ORDER BY gm.joined_at ASC`,
      [group.id, cycle.id],
    );
    members = memberRows.rows.map((r: any) => ({ firstName: r.first_name, heads: r.heads }));
    const turnRows = await query<any>(
      q,
      `SELECT t.turn_number, u.first_name, u.last_name
       FROM turns t JOIN users u ON u.id = t.beneficiary_user_id
       WHERE t.cycle_id = $1 ORDER BY t.turn_number ASC`,
      [cycle.id],
    );
    turnOrder = turnRows.rows.map((r: any) => ({
      turnNumber: r.turn_number,
      beneficiaryFirstName: r.first_name,
      beneficiaryLastName: r.last_name,
    }));
  }
  return {
    code: invitation.code,
    status: invitation.status === 'PENDING' && usability.reason === 'INVITATION_EXPIRED' ? 'EXPIRED' : invitation.status,
    expiresAt: invitation.expires_at,
    canAccept: usability.usable,
    reason: usability.reason ?? null,
    alreadyMember,
    group: {
      id: group.id,
      name: group.name,
      description: group.description,
      status: group.status,
      ownerFirstName: owner?.first_name ?? null,
      membersCount: membersCount?.c ?? 0,
    },
    conditions,
    members,
    turnOrder,
  };
}

/**
 * Accept an invitation: add (or reactivate) the member, allocate heads in the
 * live draft cycle. If the cycle was already awaiting validation, changes to
 * the conditions restart the validation.
 */
export async function acceptInvitation(
  db: Db,
  env: Env,
  input: { code: string; userId: string; headCount: number; groupId?: string },
) {
  return db.tx(async (tx) => {
    const invitation = await tx
      .query<any>('SELECT * FROM invitations WHERE code = $1 FOR UPDATE', [input.code.trim().toUpperCase()])
      .then((r) => r.rows[0]);
    if (!invitation || (input.groupId && invitation.group_id !== input.groupId)) {
      throw notFound('INVITATION_NOT_FOUND', 'Invitation introuvable.');
    }
    if (invitation.status === 'REVOKED' || invitation.status === 'DECLINED') {
      throw conflict('INVITATION_INVALID', "Cette invitation n'est plus valide.");
    }
    if (invitation.status === 'EXPIRED' || new Date(invitation.expires_at).getTime() < Date.now()) {
      await tx.query(`UPDATE invitations SET status = 'EXPIRED' WHERE id = $1 AND status = 'PENDING'`, [invitation.id]);
      throw conflict('INVITATION_EXPIRED', 'Cette invitation a expiré.');
    }
    if (invitation.status === 'ACCEPTED' || invitation.uses >= invitation.max_uses) {
      throw conflict('INVITATION_ALREADY_USED', 'Cette invitation a déjà été utilisée.');
    }
    const group = await getGroupOr404(tx, invitation.group_id);
    if (['ACTIVE', 'COMPLETED', 'ARCHIVED', 'SUSPENDED'].includes(group.status)) {
      throw conflict('GROUP_NOT_JOINABLE', "Ce groupe n'accepte plus de nouveaux membres.");
    }
    const existing = await queryOne<any>(
      tx,
      'SELECT * FROM group_members WHERE group_id = $1 AND user_id = $2',
      [group.id, input.userId],
    );
    if (existing && existing.status === 'ACTIVE') {
      throw conflict('ALREADY_MEMBER', 'Tu es déjà membre de ce groupe.');
    }

    let membershipId: string;
    if (existing) {
      await tx.query(
        `UPDATE group_members SET status = 'ACTIVE', role = 'MEMBER', joined_at = now(), left_at = NULL WHERE id = $1`,
        [existing.id],
      );
      membershipId = existing.id;
    } else {
      membershipId = newId();
      await tx.query(
        `INSERT INTO group_members (id, group_id, user_id, role, status) VALUES ($1, $2, $3, 'MEMBER', 'ACTIVE')`,
        [membershipId, group.id, input.userId],
      );
    }

    const live = await getLiveCycle(tx, group.id);
    let cycleId: string | null = null;
    if (live) {
      if (live.status === 'ACTIVE') {
        throw conflict('CYCLE_IN_PROGRESS', 'Un cycle est en cours dans ce groupe.');
      }
      if (live.status !== 'DRAFT') {
        // New member changes the conditions: validations must be confirmed again.
        await tx.query('DELETE FROM cycle_participants WHERE cycle_id = $1', [live.id]);
        await tx.query(`UPDATE cycles SET status = 'DRAFT', updated_at = now() WHERE id = $1`, [live.id]);
      }
      const maxHead = await queryOne<{ m: number }>(
        tx,
        'SELECT COALESCE(max(head_number), 0)::int AS m FROM heads WHERE cycle_id = $1 AND group_member_id = $2',
        [live.id, membershipId],
      );
      const start = maxHead?.m ?? 0;
      for (let i = 1; i <= input.headCount; i += 1) {
        await tx.query(
          `INSERT INTO heads (id, cycle_id, group_member_id, head_number, status) VALUES ($1, $2, $3, $4, 'ACTIVE')`,
          [newId(), live.id, membershipId, start + i],
        );
      }
      await recalcTotalHeads(tx, live.id);
      cycleId = live.id;
    }

    const newUses = invitation.uses + 1;
    await tx.query(
      `UPDATE invitations SET uses = $2, status = CASE WHEN $2 >= max_uses THEN 'ACCEPTED' ELSE status END WHERE id = $1`,
      [invitation.id, newUses],
    );

    if (group.status !== 'PENDING') {
      await tx.query(`UPDATE groups SET status = 'PENDING', updated_at = now() WHERE id = $1`, [group.id]);
    }

    await addGroupEvent(tx, {
      groupId: group.id,
      cycleId,
      actorId: input.userId,
      type: 'MEMBER_JOINED',
      message: 'Un nouveau membre a rejoint le groupe.',
      messageEn: 'A new member joined the group.',
    });
    await writeAudit(tx, {
      actorId: input.userId,
      action: 'INVITATION_ACCEPTED',
      entityType: 'group',
      entityId: group.id,
      newValue: { invitationId: invitation.id, membershipId, headCount: input.headCount },
    });
    const user = await findUserById(tx, input.userId);
    await notify(tx, env, {
      userId: group.owner_id,
      type: 'INVITATION_ACCEPTED',
      title: 'Invitation acceptée',
      message: `${user?.first_name ?? 'Un membre'} a rejoint « ${group.name} ».`,
      titleEn: 'Invitation accepted',
      messageEn: `${user?.first_name ?? 'A member'} joined “${group.name}”.`,
      data: { groupId: group.id },
    });
    return {
      group: { id: group.id, name: group.name },
      membership: { id: membershipId, role: 'MEMBER', status: 'ACTIVE' },
      headsAdded: input.headCount,
      cycleId,
    };
  });
}

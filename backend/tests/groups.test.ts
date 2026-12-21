import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createTestContext, futureDate, signup, type TestContext } from './helpers';

describe('Groupes, invitations et membres', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('crée un groupe en brouillon avec le créateur comme responsable', async () => {
    const owner = await signup(ctx, '+242061000010', 'Paul');
    const res = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Bureau' });
    expect(res.status).toBe(201);
    expect(res.body.data.group.status).toBe('DRAFT');
    expect(res.body.data.group.role).toBe('OWNER');
    expect(res.body.data.group.membersCount).toBe(1);
    expect(res.body.data.cycle).toBeNull();

    const detail = await ctx.api.get(`/api/v1/groups/${res.body.data.group.id}`).set('Authorization', bearer(owner.token));
    expect(detail.body.data.cycles).toHaveLength(0);

    const history = await ctx.api.get(`/api/v1/groups/${res.body.data.group.id}/history`).set('Authorization', bearer(owner.token));
    expect(history.body.data.events.map((e: any) => e.type)).toContain('GROUP_CREATED');

    const empty = await ctx.api.get('/api/v1/groups').set('Authorization', bearer(owner.token));
    expect(empty.body.data.groups).toHaveLength(1);
    expect(empty.body.data.groups[0].status).toBe('DRAFT');
  });

  it('enregistre les conditions de cotisation et refuse une date de début passée', async () => {
    const owner = await signup(ctx, '+242061000011', 'Paul');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
    const groupId = group.body.data.group.id;

    const missing = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000 });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('CYCLE_CONDITIONS_INCOMPLETE');

    const past = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: '2020-01-01' });
    expect(past.status).toBe(400);
    expect(past.body.error.code).toBe('START_DATE_PAST');

    const bad = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: -5, frequency: 'WEEKLY' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const ok = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: futureDate(7) });
    expect(ok.status).toBe(200);
    expect(ok.body.data.cycle.amountPerHead).toBe(10000);
    expect(ok.body.data.cycle.frequency).toBe('WEEKLY');
    expect(ok.body.data.cycle.status).toBe('DRAFT');
    expect(ok.body.data.cycle.cycleNumber).toBe(1);
  });

  it('invite, prévisualise et accepte un membre avec plusieurs têtes', async () => {
    const owner = await signup(ctx, '+242061000012', 'Paul');
    const marie = await signup(ctx, '+242061000013', 'Marie');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
    const groupId = group.body.data.group.id;
    await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: futureDate(7) });

    const inv = await ctx.api
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', bearer(owner.token))
      .send({ maxUses: 1 });
    expect(inv.status).toBe(201);
    const code = inv.body.data.invitation.code;
    expect(inv.body.data.invitation.shareUrl).toContain(`/invite/${code}`);

    const preview = await ctx.api.get(`/api/v1/invitations/${code}`).set('Authorization', bearer(marie.token));
    expect(preview.status).toBe(200);
    expect(preview.body.data.invitation.group.name).toBe('Famille');
    expect(preview.body.data.invitation.conditions.amountPerHead).toBe(10000);
    expect(preview.body.data.invitation.canAccept).toBe(true);

    const accept = await ctx.api
      .post(`/api/v1/invitations/${code}/accept`)
      .set('Authorization', bearer(marie.token))
      .send({ headCount: 2 });
    expect(accept.status).toBe(201);
    expect(accept.body.data.headsAdded).toBe(2);

    const reused = await ctx.api
      .post(`/api/v1/invitations/${code}/accept`)
      .set('Authorization', bearer(marie.token))
      .send({ headCount: 1 });
    expect(reused.status).toBe(409);

    const heads = await ctx.api.get(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token));
    // Owner has 1 default head, Marie has 2.
    expect(heads.body.data.totalHeads).toBe(3);
    expect(heads.body.data.heads.filter((h: any) => h.userId === marie.id)).toHaveLength(2);
    expect(heads.body.data.heads.filter((h: any) => h.userId === owner.id)).toHaveLength(1);

    const detail = await ctx.api.get(`/api/v1/groups/${groupId}`).set('Authorization', bearer(owner.token));
    expect(detail.body.data.group.status).toBe('PENDING');
    expect(detail.body.data.group.membersCount).toBe(2);
  });

  it('gère expiration, révocation et refus des invitations', async () => {
    const owner = await signup(ctx, '+242061000014', 'Paul');
    const marie = await signup(ctx, '+242061000015', 'Marie');
    const jean = await signup(ctx, '+242061000016', 'Jean');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Amis' });
    const groupId = group.body.data.group.id;

    const expiring = await ctx.api
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', bearer(owner.token))
      .send({ expiresInHours: 1 });
    await ctx.db.query(`UPDATE invitations SET expires_at = now() - interval '1 hour' WHERE code = $1`, [expiring.body.data.invitation.code]);
    const expired = await ctx.api.get(`/api/v1/invitations/${expiring.body.data.invitation.code}`).set('Authorization', bearer(marie.token));
    expect(expired.body.data.invitation.status).toBe('EXPIRED');
    expect(expired.body.data.invitation.canAccept).toBe(false);
    const expiredAccept = await ctx.api
      .post(`/api/v1/invitations/${expiring.body.data.invitation.code}/accept`)
      .set('Authorization', bearer(marie.token))
      .send({});
    expect(expiredAccept.status).toBe(409);
    expect(expiredAccept.body.error.code).toBe('INVITATION_EXPIRED');

    const revokable = await ctx.api
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', bearer(owner.token))
      .send({});
    const invitationId = revokable.body.data.invitation.id;
    const code = revokable.body.data.invitation.code;
    const revoke = await ctx.api.delete(`/api/v1/groups/${groupId}/invitations/${invitationId}`).set('Authorization', bearer(owner.token));
    expect(revoke.status).toBe(200);
    const preview = await ctx.api.get(`/api/v1/invitations/${code}`).set('Authorization', bearer(marie.token));
    expect(preview.body.data.invitation.canAccept).toBe(false);

    const declinable = await ctx.api
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', bearer(owner.token))
      .send({});
    const decline = await ctx.api
      .post(`/api/v1/invitations/${declinable.body.data.invitation.code}/decline`)
      .set('Authorization', bearer(jean.token))
      .send({});
    expect(decline.status).toBe(200);
    const afterDecline = await ctx.api
      .post(`/api/v1/invitations/${declinable.body.data.invitation.code}/accept`)
      .set('Authorization', bearer(jean.token))
      .send({});
    expect(afterDecline.status).toBe(409);
    expect(afterDecline.body.error.code).toBe('INVITATION_INVALID');
  });

  it('refuse les actions de responsable à un simple membre et l’accès aux non-membres', async () => {
    const owner = await signup(ctx, '+242061000017', 'Paul');
    const member = await signup(ctx, '+242061000018', 'Marie');
    const outsider = await signup(ctx, '+242061000019', 'Intrus');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
    const groupId = group.body.data.group.id;
    await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: futureDate(7) });
    const inv = await ctx.api.post(`/api/v1/groups/${groupId}/invitations`).set('Authorization', bearer(owner.token)).send({});
    await ctx.api.post(`/api/v1/invitations/${inv.body.data.invitation.code}/accept`).set('Authorization', bearer(member.token)).send({});

    const outsiderGroup = await ctx.api.get(`/api/v1/groups/${groupId}`).set('Authorization', bearer(outsider.token));
    expect(outsiderGroup.status).toBe(403);
    expect(outsiderGroup.body.error.code).toBe('NOT_GROUP_MEMBER');
    const outsiderMembers = await ctx.api.get(`/api/v1/groups/${groupId}/members`).set('Authorization', bearer(outsider.token));
    expect(outsiderMembers.status).toBe(403);

    const memberPatch = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(member.token))
      .send({ contributionAmountPerHead: 500 });
    expect(memberPatch.status).toBe(403);
    expect(memberPatch.body.error.code).toBe('NOT_GROUP_OWNER');

    const memberInvite = await ctx.api.post(`/api/v1/groups/${groupId}/invitations`).set('Authorization', bearer(member.token)).send({});
    expect(memberInvite.status).toBe(403);

    const memberHeads = await ctx.api
      .post(`/api/v1/groups/${groupId}/heads`)
      .set('Authorization', bearer(member.token))
      .send({ count: 1 });
    expect(memberHeads.status).toBe(403);

    const memberAnnouncement = await ctx.api
      .post(`/api/v1/groups/${groupId}/announcements`)
      .set('Authorization', bearer(member.token))
      .send({ title: 'Test', content: 'Contenu' });
    expect(memberAnnouncement.status).toBe(403);
  });

  it('permet au responsable de gérer les têtes et l’ordre, et publie des annonces', async () => {
    const owner = await signup(ctx, '+242061000020', 'Paul');
    const marie = await signup(ctx, '+242061000021', 'Marie');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
    const groupId = group.body.data.group.id;
    const patch = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 5000, frequency: 'MONTHLY', startDate: futureDate(10) });
    const cycleId = patch.body.data.cycle.id;
    const inv = await ctx.api.post(`/api/v1/groups/${groupId}/invitations`).set('Authorization', bearer(owner.token)).send({});
    await ctx.api.post(`/api/v1/invitations/${inv.body.data.invitation.code}/accept`).set('Authorization', bearer(marie.token)).send({ headCount: 1 });

    const add = await ctx.api
      .post(`/api/v1/groups/${groupId}/heads`)
      .set('Authorization', bearer(owner.token))
      .send({ count: 1 });
    expect(add.status).toBe(201);
    expect(add.body.data.totalHeads).toBe(3);

    const ownerHead = add.body.data.heads.find((h: any) => h.userId === owner.id && h.turnNumber === null);
    const del = await ctx.api.delete(`/api/v1/heads/${ownerHead.id}`).set('Authorization', bearer(owner.token));
    expect(del.status).toBe(200);
    expect(del.body.data.totalHeads).toBe(2);

    const heads = await ctx.api.get(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token));
    const headIds = heads.body.data.heads.map((h: any) => h.id);
    const random = await ctx.api
      .post(`/api/v1/cycles/${cycleId}/turn-order`)
      .set('Authorization', bearer(owner.token))
      .send({ mode: 'RANDOM' });
    expect(random.status).toBe(200);
    expect(random.body.data.turns).toHaveLength(2);
    expect(random.body.data.turns.map((t: any) => t.headId).sort()).toEqual([...headIds].sort());
    expect(random.body.data.turns.map((t: any) => t.turnNumber)).toEqual([1, 2]);

    const badOrder = await ctx.api
      .post(`/api/v1/cycles/${cycleId}/turn-order`)
      .set('Authorization', bearer(owner.token))
      .send({ mode: 'MANUAL', headIds: [headIds[0], headIds[0]] });
    expect(badOrder.status).toBe(400);
    expect(badOrder.body.error.code).toBe('INVALID_TURN_ORDER');

    const announce = await ctx.api
      .post(`/api/v1/groups/${groupId}/announcements`)
      .set('Authorization', bearer(owner.token))
      .send({ title: 'Réunion', content: 'Réunion reportée à samedi.' });
    expect(announce.status).toBe(201);
    const list = await ctx.api.get(`/api/v1/groups/${groupId}/announcements`).set('Authorization', bearer(marie.token));
    expect(list.status).toBe(200);
    expect(list.body.data.announcements[0].title).toBe('Réunion');
    const notifs = await ctx.api.get('/api/v1/notifications').set('Authorization', bearer(marie.token));
    expect(notifs.body.data.notifications.some((n: any) => n.type === 'ANNOUNCEMENT')).toBe(true);
  });

  it('gère le départ d’un membre avant démarrage et le transfert de responsabilité', async () => {
    const owner = await signup(ctx, '+242061000022', 'Paul');
    const marie = await signup(ctx, '+242061000023', 'Marie');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
    const groupId = group.body.data.group.id;
    const patch = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: futureDate(7) });
    const cycleId = patch.body.data.cycle.id;
    const inv = await ctx.api.post(`/api/v1/groups/${groupId}/invitations`).set('Authorization', bearer(owner.token)).send({});
    await ctx.api.post(`/api/v1/invitations/${inv.body.data.invitation.code}/accept`).set('Authorization', bearer(marie.token)).send({ headCount: 1 });
    await ctx.api.post(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token)).send({ count: 1 });
    const heads = await ctx.api.get(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token));
    await ctx.api
      .post(`/api/v1/cycles/${cycleId}/turn-order`)
      .set('Authorization', bearer(owner.token))
      .send({ mode: 'MANUAL', headIds: heads.body.data.heads.map((h: any) => h.id) });

    const ownerLeave = await ctx.api.post(`/api/v1/groups/${groupId}/leave`).set('Authorization', bearer(owner.token)).send({});
    expect(ownerLeave.status).toBe(409);
    expect(ownerLeave.body.error.code).toBe('OWNER_CANNOT_LEAVE');

    const leave = await ctx.api.post(`/api/v1/groups/${groupId}/leave`).set('Authorization', bearer(marie.token)).send({});
    expect(leave.status).toBe(200);
    const marieAccess = await ctx.api.get(`/api/v1/groups/${groupId}`).set('Authorization', bearer(marie.token));
    expect(marieAccess.status).toBe(403);
    // Owner keeps the 2 heads (1 default + 1 added); Marie's head and turn are removed.
    const headsAfter = await ctx.api.get(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token));
    expect(headsAfter.body.data.totalHeads).toBe(2);
    const turnsAfter = await ctx.api.get(`/api/v1/cycles/${cycleId}/turns`).set('Authorization', bearer(owner.token));
    expect(turnsAfter.body.data.turns).toHaveLength(2);
    expect(turnsAfter.body.data.turns.map((t: any) => t.turnNumber)).toEqual([1, 2]);

    // Re-invite Marie then transfer ownership.
    const inv2 = await ctx.api.post(`/api/v1/groups/${groupId}/invitations`).set('Authorization', bearer(owner.token)).send({});
    await ctx.api.post(`/api/v1/invitations/${inv2.body.data.invitation.code}/accept`).set('Authorization', bearer(marie.token)).send({ headCount: 1 });
    const transfer = await ctx.api
      .post(`/api/v1/groups/${groupId}/transfer-ownership`)
      .set('Authorization', bearer(owner.token))
      .send({ userId: marie.id });
    expect(transfer.status).toBe(200);
    expect(transfer.body.data.group.role).toBe('MEMBER');
    const oldOwnerPatch = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ name: 'Renommé' });
    expect(oldOwnerPatch.status).toBe(403);
    const newOwnerPatch = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(marie.token))
      .send({ name: 'Renommé' });
    expect(newOwnerPatch.status).toBe(200);
    const audits = await ctx.db.query<any>(`SELECT action FROM audit_logs WHERE action = 'GROUP_OWNERSHIP_TRANSFERRED'`);
    expect(audits.rows).toHaveLength(1);
    const history = await ctx.api.get(`/api/v1/groups/${groupId}/history`).set('Authorization', bearer(marie.token));
    expect(history.body.data.events.map((e: any) => e.type)).toContain('OWNER_CHANGED');
  });

  it('crée et consulte une réclamation', async () => {
    const user = await signup(ctx, '+242061000024', 'Paul');
    const other = await signup(ctx, '+242061000025', 'Autre');
    const created = await ctx.api
      .post('/api/v1/complaints')
      .set('Authorization', bearer(user.token))
      .send({ category: 'WRONG_AMOUNT', description: 'Le montant affiché ne correspond pas à ma cotisation.' });
    expect(created.status).toBe(201);
    expect(created.body.data.complaint.status).toBe('NEW');
    expect(created.body.data.complaint.reference).toMatch(/^REC-/);
    const detail = await ctx.api.get(`/api/v1/complaints/${created.body.data.complaint.id}`).set('Authorization', bearer(user.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.events).toHaveLength(1);
    const forbiddenRead = await ctx.api.get(`/api/v1/complaints/${created.body.data.complaint.id}`).set('Authorization', bearer(other.token));
    expect(forbiddenRead.status).toBe(404);
    const short = await ctx.api
      .post('/api/v1/complaints')
      .set('Authorization', bearer(user.token))
      .send({ category: 'OTHER', description: 'court' });
    expect(short.status).toBe(400);
  });

  it('gère les préférences et la lecture des notifications', async () => {
    const user = await signup(ctx, '+242061000026', 'Paul');
    const prefs = await ctx.api.get('/api/v1/users/me/notification-preferences').set('Authorization', bearer(user.token));
    expect(prefs.body.data.preferences.reminders).toBe(true);
    const updated = await ctx.api
      .patch('/api/v1/users/me/notification-preferences')
      .set('Authorization', bearer(user.token))
      .send({ announcements: false });
    expect(updated.body.data.preferences.announcements).toBe(false);

    await ctx.db.query(
      `INSERT INTO notifications (id, user_id, type, title, message) VALUES (gen_random_uuid(), $1, 'SECURITY_ALERT', 'Test', 'Message')`,
      [user.id],
    );
    const list = await ctx.api.get('/api/v1/notifications').set('Authorization', bearer(user.token));
    expect(list.body.data.unreadCount).toBe(1);
    const notificationId = list.body.data.notifications[0].id;
    const read = await ctx.api.patch(`/api/v1/notifications/${notificationId}/read`).set('Authorization', bearer(user.token)).send({});
    expect(read.status).toBe(200);
    const list2 = await ctx.api.get('/api/v1/notifications').set('Authorization', bearer(user.token));
    expect(list2.body.data.unreadCount).toBe(0);
  });
});

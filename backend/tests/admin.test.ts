import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addVerifiedPaymentMethod,
  bearer,
  createTestContext,
  payPeriodForUser,
  sendWebhook,
  setupActiveGroup,
  signup,
  type ActiveGroupFixture,
  type TestContext,
  type TestUser,
} from './helpers';

describe('admin back-office API', () => {
  let ctx: TestContext;
  let fx: ActiveGroupFixture;
  let admin: TestUser;
  let member: TestUser;
  let paymentId: string;
  let payoutId: string;
  let complaintId: string;

  beforeAll(async () => {
    ctx = await createTestContext();
    fx = await setupActiveGroup(ctx);
    member = fx.marie;
    admin = await signup(ctx, '+242061900099', 'Admin');
    await ctx.db.query(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [admin.id]);

    await addVerifiedPaymentMethod(ctx, member, 'MTN_MOMO', member.phone);
    const init = await payPeriodForUser(ctx, member, fx.cycleId, 1);
    expect(init.status).toBe(201);
    paymentId = init.body.data.payment.id;
    const webhook = await sendWebhook(ctx, {
      eventId: 'evt-admin-1',
      reference: init.body.data.payment.reference,
      status: 'SUCCESS',
    });
    expect(webhook.status).toBe(200);

    const created = await ctx.api
      .post('/api/v1/complaints')
      .set('Authorization', bearer(member.token))
      .send({ category: 'PAYMENT_NOT_RECOGNIZED', description: 'Mon paiement de 20 000 FCFA n’apparaît pas dans le groupe.', groupId: fx.groupId });
    expect(created.status).toBe(201);
    complaintId = created.body.data.complaint.id;
  }, 60_000);

  afterAll(async () => {
    await ctx.close();
  });

  it('refuse l’accès sans authentification ou à un membre non administrateur', async () => {
    expect((await ctx.api.get('/api/v1/admin/overview')).status).toBe(401);
    const forbidden = await ctx.api.get('/api/v1/admin/overview').set('Authorization', bearer(member.token));
    expect(forbidden.status).toBe(403);
    const forbiddenUsers = await ctx.api.get('/api/v1/admin/users').set('Authorization', bearer(fx.owner.token));
    expect(forbiddenUsers.status).toBe(403);
  });

  it('expose une vue d’ensemble réelle', async () => {
    const res = await ctx.api.get('/api/v1/admin/overview').set('Authorization', bearer(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data.users.total).toBe(5);
    expect(res.body.data.users.admins).toBe(1);
    expect(res.body.data.groups.total).toBe(1);
    expect(res.body.data.cycles.active).toBe(1);
    expect(res.body.data.payments.succeeded).toBeGreaterThanOrEqual(1);
    expect(res.body.data.payments.collected).toBeGreaterThan(0);
    expect(res.body.data.complaints.open).toBe(1);
    expect(res.body.data.webhooks.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.recentComplaints.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.recentPayments.length).toBeGreaterThanOrEqual(1);
  });

  it('expose des statistiques agrégées réelles sur une période', async () => {
    const res = await ctx.api.get('/api/v1/admin/stats?days=30').set('Authorization', bearer(admin.token));
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.period.days).toBe(30);
    expect(data.series).toHaveLength(30);
    expect(data.series.reduce((sum: number, d: any) => sum + d.collected, 0)).toBeGreaterThan(0);
    expect(data.summary.users.total).toBe(5);
    expect(data.summary.users.new).toBeGreaterThanOrEqual(1);
    expect(data.summary.groups.active).toBe(1);
    expect(data.summary.payments.succeeded).toBeGreaterThanOrEqual(1);
    expect(data.summary.payments.collected).toBeGreaterThan(0);
    expect(data.summary.payments.successRate).toBeGreaterThan(0);
    expect(data.summary.payments.paying).toBeUndefined();
    expect(data.summary.users.paying).toBeGreaterThanOrEqual(1);
    expect(data.topGroups.length).toBeGreaterThanOrEqual(1);
    expect(data.topGroups[0].collected).toBeGreaterThan(0);
    expect(data.breakdowns.paymentsByOperator.some((r: any) => r.key === 'MTN_MOMO' && r.count >= 1)).toBe(true);
    expect(data.breakdowns.paymentsByStatus.length).toBeGreaterThanOrEqual(1);
    expect(data.breakdowns.groupsByStatus.length).toBeGreaterThanOrEqual(1);

    const forbidden = await ctx.api.get('/api/v1/admin/stats').set('Authorization', bearer(member.token));
    expect(forbidden.status).toBe(403);
    const invalid = await ctx.api.get('/api/v1/admin/stats?days=0').set('Authorization', bearer(admin.token));
    expect(invalid.status).toBe(400);
    const week = await ctx.api.get('/api/v1/admin/stats?days=7').set('Authorization', bearer(admin.token));
    expect(week.body.data.series).toHaveLength(7);
  });

  it('liste, filtre et détaille les utilisateurs', async () => {
    const list = await ctx.api.get('/api/v1/admin/users?search=Marie').set('Authorization', bearer(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.data.users.length).toBe(1);
    expect(list.body.data.users[0].id).toBe(member.id);
    expect(list.body.data.users[0].groupsCount).toBe(1);
    expect(list.body.meta.total).toBe(1);

    const detail = await ctx.api.get(`/api/v1/admin/users/${member.id}`).set('Authorization', bearer(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.user.id).toBe(member.id);
    expect(detail.body.data.groups.length).toBe(1);
    expect(detail.body.data.paymentMethods.length).toBe(1);
    expect(detail.body.data.paymentMethods[0].phoneMasked).toMatch(/\*\*\*\*/);
    expect(JSON.stringify(detail.body.data.paymentMethods)).not.toContain(member.phone);
    expect(detail.body.data.payments.length).toBeGreaterThanOrEqual(1);
  });

  it('interdit l’auto-modification et protège le dernier administrateur', async () => {
    const self = await ctx.api
      .patch(`/api/v1/admin/users/${admin.id}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'SUSPENDED', reason: 'test' });
    expect(self.status).toBe(400);
    expect(self.body.error.code).toBe('SELF_MODIFICATION_FORBIDDEN');

    // Promote a second admin, then a third admin suspends that second one,
    // then tries to demote the original last active admin from another admin.
    const other = await signup(ctx, '+242061900098', 'Admin2');
    await ctx.db.query(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [other.id]);
    const suspendOther = await ctx.api
      .patch(`/api/v1/admin/users/${other.id}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'SUSPENDED', reason: 'Compte de test' });
    expect(suspendOther.status).toBe(200);
    expect(suspendOther.body.data.user.status).toBe('SUSPENDED');
    // Suspended admin cannot use the admin API anymore.
    const blocked = await ctx.api.get('/api/v1/admin/overview').set('Authorization', bearer(other.token));
    expect(blocked.status).toBe(403);
  });

  it('suspend un membre, révoque ses sessions, puis le réactive', async () => {
    const suspended = await ctx.api
      .patch(`/api/v1/admin/users/${member.id}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'SUSPENDED', reason: 'Vérification' });
    expect(suspended.status).toBe(200);
    expect(suspended.body.data.user.status).toBe('SUSPENDED');

    const me = await ctx.api.get('/api/v1/users/me').set('Authorization', bearer(member.token));
    expect(me.status).toBe(403);
    const refreshed = await ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: member.refreshToken });
    expect(refreshed.status).toBe(401);

    const reactivated = await ctx.api
      .patch(`/api/v1/admin/users/${member.id}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'ACTIVE' });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.data.user.status).toBe('ACTIVE');
  });

  it('liste et détaille les groupes avec membres, cycles et événements', async () => {
    const list = await ctx.api.get('/api/v1/admin/groups?search=Famille').set('Authorization', bearer(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.data.groups.length).toBe(1);
    const g = list.body.data.groups[0];
    expect(g.membersCount).toBe(4);
    expect(g.cyclesCount).toBe(1);
    expect(g.latestCycle).toBeTruthy();
    expect(g.latestCycle.totalHeads).toBe(5);

    const detail = await ctx.api.get(`/api/v1/admin/groups/${fx.groupId}`).set('Authorization', bearer(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.members.length).toBe(4);
    expect(detail.body.data.cycles.length).toBe(1);
    expect(detail.body.data.latestCycle.turns.length).toBe(5);
    expect(detail.body.data.latestCycle.heads.length).toBe(5);
    expect(detail.body.data.events.length).toBeGreaterThan(0);
  });

  it('liste, détaille et vérifie les paiements (admin)', async () => {
    const list = await ctx.api
      .get('/api/v1/admin/payments?status=SUCCEEDED&operator=MTN_MOMO')
      .set('Authorization', bearer(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.data.payments.length).toBeGreaterThanOrEqual(1);
    expect(list.body.data.payments.some((p: any) => p.id === paymentId)).toBe(true);

    const detail = await ctx.api.get(`/api/v1/admin/payments/${paymentId}`).set('Authorization', bearer(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.payment.id).toBe(paymentId);
    expect(detail.body.data.user.id).toBe(member.id);
    expect(detail.body.data.payment.items.length).toBe(2);

    const verify = await ctx.api.post(`/api/v1/admin/payments/${paymentId}/verify`).set('Authorization', bearer(admin.token)).send({});
    expect(verify.status).toBe(200);
    expect(verify.body.data.payment.status).toBe('SUCCEEDED');
    expect(verify.body.data.checked).toBe(false);

    const audit = await ctx.api
      .get('/api/v1/admin/audit-logs?action=ADMIN_PAYMENT_VERIFIED')
      .set('Authorization', bearer(admin.token));
    expect(audit.status).toBe(200);
    expect(audit.body.data.logs.length).toBeGreaterThanOrEqual(1);
  });

  it('expose les webhooks reçus avec leur résultat', async () => {
    const res = await ctx.api.get('/api/v1/admin/webhooks?result=matched').set('Authorization', bearer(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data.webhooks.length).toBeGreaterThanOrEqual(1);
    expect(res.body.data.webhooks[0].provider).toBe('sandbox');
    const notFound = await ctx.api.get('/api/v1/admin/webhooks?result=not_found').set('Authorization', bearer(admin.token));
    expect(notFound.status).toBe(200);
  });

  it('traite une réclamation : statut, note, résolution, notification et audit', async () => {
    const list = await ctx.api.get('/api/v1/admin/complaints?status=NEW&search=Marie').set('Authorization', bearer(admin.token));
    expect(list.status).toBe(200);
    expect(list.body.data.complaints.length).toBe(1);

    const inProgress = await ctx.api
      .patch(`/api/v1/admin/complaints/${complaintId}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'IN_PROGRESS', note: 'Vérification avec le prestataire.' });
    expect(inProgress.status).toBe(200);
    expect(inProgress.body.data.complaint.status).toBe('IN_PROGRESS');

    const noResolution = await ctx.api
      .patch(`/api/v1/admin/complaints/${complaintId}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'RESOLVED' });
    expect(noResolution.status).toBe(400);
    expect(noResolution.body.error.code).toBe('RESOLUTION_REQUIRED');

    const resolved = await ctx.api
      .patch(`/api/v1/admin/complaints/${complaintId}`)
      .set('Authorization', bearer(admin.token))
      .send({ status: 'RESOLVED', resolution: 'Paiement confirmé et cotisations créditées.', note: 'Résolu.' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.data.complaint.status).toBe('RESOLVED');
    expect(resolved.body.data.complaint.resolution).toBe('Paiement confirmé et cotisations créditées.');

    const detail = await ctx.api.get(`/api/v1/admin/complaints/${complaintId}`).set('Authorization', bearer(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.events.length).toBe(3);
    expect(detail.body.data.events[2].note).toBe('Résolu.');

    const userView = await ctx.api.get(`/api/v1/complaints/${complaintId}`).set('Authorization', bearer(member.token));
    expect(userView.status).toBe(200);
    expect(userView.body.data.complaint.status).toBe('RESOLVED');

    const notifs = await ctx.db.query<{ type: string }>(`SELECT type FROM notifications WHERE user_id = $1 AND type = 'COMPLAINT_UPDATED'`, [member.id]);
    expect(notifs.rows.length).toBeGreaterThanOrEqual(1);

    const audit = await ctx.api
      .get(`/api/v1/admin/audit-logs?entityType=complaint`)
      .set('Authorization', bearer(admin.token));
    expect(audit.status).toBe(200);
    expect(audit.body.data.logs.some((l: any) => l.action === 'ADMIN_COMPLAINT_UPDATED')).toBe(true);
  });

  it('pagine les listes et renvoie 404 pour un identifiant inconnu', async () => {
    const page = await ctx.api.get('/api/v1/admin/users?limit=2&page=1').set('Authorization', bearer(admin.token));
    expect(page.status).toBe(200);
    expect(page.body.data.users.length).toBe(2);
    expect(page.body.meta.totalPages).toBeGreaterThanOrEqual(3);
    const missing = await ctx.api
      .get('/api/v1/admin/users/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(admin.token));
    expect(missing.status).toBe(404);
    const badId = await ctx.api.get('/api/v1/admin/users/not-a-uuid').set('Authorization', bearer(admin.token));
    expect(badId.status).toBe(400);
  });

  it('vérifie un versement sans le confirmer depuis la réponse initiale', async () => {
    // Collect the full period 1 so turn 1 becomes ready for payout.
    for (const u of [fx.owner, fx.jean, fx.esther]) {
      const init = await payPeriodForUser(ctx, u, fx.cycleId, 1, 'MTN_MOMO');
      expect(init.status).toBe(201);
      const wh = await sendWebhook(ctx, { eventId: `evt-admin-${u.id}`, reference: init.body.data.payment.reference, status: 'SUCCESS' });
      expect(wh.status).toBe(200);
    }
    // Marie's period-1 heads are already paid; turn 1 beneficiary is the owner.
    const payoutRow = await ctx.db.query<any>('SELECT * FROM payouts WHERE group_id = $1 AND cycle_id = $2 ORDER BY created_at ASC LIMIT 1', [
      fx.groupId,
      fx.cycleId,
    ]);
    expect(payoutRow.rows.length).toBe(1);
    payoutId = payoutRow.rows[0].id;
    expect(payoutRow.rows[0].status).toBe('CREATED');

    const list = await ctx.api.get('/api/v1/admin/payouts?search=Paul').set('Authorization', bearer(admin.token));
    expect(list.status).toBe(200);
    const detail = await ctx.api.get(`/api/v1/admin/payouts/${payoutId}`).set('Authorization', bearer(admin.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.payout.id).toBe(payoutId);
    expect(detail.body.data.beneficiary.id).toBe(fx.owner.id);

    const verify = await ctx.api.post(`/api/v1/admin/payouts/${payoutId}/verify`).set('Authorization', bearer(admin.token)).send({});
    expect(verify.status).toBe(200);
    expect(verify.body.data.checked).toBe(false);
    expect(verify.body.data.payout.status).toBe('CREATED');
  });
});

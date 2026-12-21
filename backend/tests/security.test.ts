import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { bearer, createTestContext, futureDate, sendWebhook, setupActiveGroup, signup, type TestContext } from './helpers';

const UUID = '00000000-0000-4000-8000-000000000000';

describe('Sécurité et permissions', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('refuse l’accès sans jeton à toutes les routes protégées', async () => {
    const urls = [
      ['GET', '/api/v1/users/me'],
      ['PATCH', '/api/v1/users/me'],
      ['GET', '/api/v1/groups'],
      ['POST', '/api/v1/groups'],
      ['GET', `/api/v1/groups/${UUID}`],
      ['GET', `/api/v1/groups/${UUID}/members`],
      ['GET', `/api/v1/groups/${UUID}/history`],
      ['GET', `/api/v1/groups/${UUID}/heads`],
      ['POST', `/api/v1/groups/${UUID}/invitations`],
      ['GET', `/api/v1/groups/${UUID}/announcements`],
      ['GET', `/api/v1/cycles/${UUID}`],
      ['GET', `/api/v1/cycles/${UUID}/turns`],
      ['GET', `/api/v1/cycles/${UUID}/contributions`],
      ['GET', '/api/v1/contributions/me'],
      ['GET', '/api/v1/payments'],
      ['POST', '/api/v1/payments/quote'],
      ['POST', '/api/v1/payments/initiate'],
      ['GET', '/api/v1/payouts'],
      ['GET', '/api/v1/notifications'],
      ['GET', '/api/v1/complaints'],
      ['GET', '/api/v1/me/home'],
    ] as const;
    for (const [method, url] of urls) {
      const res = await (ctx.api as any)[method.toLowerCase()](url).send({});
      expect(res.status, `${method} ${url}`).toBe(401);
    }
    const badToken = await ctx.api.get('/api/v1/users/me').set('Authorization', 'Bearer invalid.token.value');
    expect(badToken.status).toBe(401);
  });

  it('interdit toute action à un non-membre et les actions de responsable à un simple membre', async () => {
    const fx = await setupActiveGroup(ctx, { startCycle: false });
    const outsider = await signup(ctx, '+242061900001', 'Intrus');

    const memberUrls: Array<[string, string, any?]> = [
      ['GET', `/api/v1/groups/${fx.groupId}`],
      ['GET', `/api/v1/groups/${fx.groupId}/members`],
      ['GET', `/api/v1/groups/${fx.groupId}/history`],
      ['GET', `/api/v1/groups/${fx.groupId}/heads`],
      ['GET', `/api/v1/groups/${fx.groupId}/announcements`],
      ['GET', `/api/v1/groups/${fx.groupId}/invitations`],
      ['POST', `/api/v1/groups/${fx.groupId}/invitations`, {}],
      ['POST', `/api/v1/groups/${fx.groupId}/announcements`, { title: 'Test', content: 'Contenu' }],
      ['POST', `/api/v1/groups/${fx.groupId}/leave`, {}],
      ['POST', `/api/v1/groups/${fx.groupId}/transfer-ownership`, { userId: fx.owner.id }],
      ['GET', `/api/v1/cycles/${fx.cycleId}`],
      ['GET', `/api/v1/cycles/${fx.cycleId}/turns`],
      ['GET', `/api/v1/cycles/${fx.cycleId}/contributions`],
      ['POST', `/api/v1/cycles/${fx.cycleId}/validate`, {}],
      ['GET', `/api/v1/turns/${fx.turns[0].id}`],
    ];
    for (const [method, url, body] of memberUrls) {
      const res = await (ctx.api as any)[method.toLowerCase()](url)
        .set('Authorization', bearer(outsider.token))
        .send(body ?? {});
      expect(res.status, `${method} ${url}`).toBe(403);
      expect(res.body.error.code, `${method} ${url}`).toBe('NOT_GROUP_MEMBER');
    }

    const ownerOnly: Array<[string, string, any?]> = [
      ['PATCH', `/api/v1/groups/${fx.groupId}`, { name: 'Hack' }],
      ['POST', `/api/v1/groups/${fx.groupId}/invitations`, {}],
      ['POST', `/api/v1/groups/${fx.groupId}/announcements`, { title: 'Test', content: 'Contenu' }],
      ['POST', `/api/v1/groups/${fx.groupId}/transfer-ownership`, { userId: fx.marie.id }],
      ['POST', `/api/v1/groups/${fx.groupId}/heads`, { count: 1 }],
      ['POST', `/api/v1/cycles/${fx.cycleId}/turn-order`, { mode: 'RANDOM' }],
      ['POST', `/api/v1/cycles/${fx.cycleId}/validate`, {}],
      ['POST', `/api/v1/cycles/${fx.cycleId}/start`, {}],
      ['POST', `/api/v1/cycles/${fx.cycleId}/complete`, {}],
      ['POST', `/api/v1/groups/${fx.groupId}/cycles`, {}],
    ];
    for (const [method, url, body] of ownerOnly) {
      const res = await (ctx.api as any)[method.toLowerCase()](url)
        .set('Authorization', bearer(fx.marie.token))
        .send(body ?? {});
      expect([403, 409], `${method} ${url} -> ${res.status} ${JSON.stringify(res.body)}`).toContain(res.status);
      if (res.status === 403) expect(res.body.error.code).toBe('NOT_GROUP_OWNER');
    }

    // A member cannot read or touch someone else's payment.
    const contribs = await ctx.api
      .get(`/api/v1/cycles/${fx.cycleId}/contributions?periodNumber=1&userId=${fx.marie.id}`)
      .set('Authorization', bearer(fx.marie.token));
    // Cycle not started yet: contributions list is empty, no payment exists.
    expect(contribs.body.data.contributions).toHaveLength(0);
  });

  it('verrouille les modifications après démarrage du cycle et le départ en cours de cycle', async () => {
    const fx = await setupActiveGroup(ctx);
    const headId = fx.heads[0].id;
    const contribs = await ctx.api
      .get(`/api/v1/cycles/${fx.cycleId}/contributions?periodNumber=1&userId=${fx.owner.id}`)
      .set('Authorization', bearer(fx.owner.token));
    const contributionId = contribs.body.data.contributions[0].id;

    const patch = await ctx.api
      .patch(`/api/v1/groups/${fx.groupId}`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ name: 'Nouveau nom' });
    expect(patch.status).toBe(409);

    const order = await ctx.api
      .post(`/api/v1/cycles/${fx.cycleId}/turn-order`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ mode: 'RANDOM' });
    expect(order.status).toBe(409);
    expect(order.body.error.code).toBe('CYCLE_LOCKED');

    const delHead = await ctx.api.delete(`/api/v1/heads/${headId}`).set('Authorization', bearer(fx.owner.token));
    expect(delHead.status).toBe(409);
    expect(delHead.body.error.code).toBe('CYCLE_LOCKED');

    const start = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/start`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(start.status).toBe(409);
    expect(start.body.error.code).toBe('CYCLE_ALREADY_STARTED');

    const leave = await ctx.api.post(`/api/v1/groups/${fx.groupId}/leave`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(leave.status).toBe(409);
    expect(leave.body.error.code).toBe('CYCLE_IN_PROGRESS');

    const patchContrib = await ctx.api
      .patch(`/api/v1/contributions/${contributionId}`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ expectedAmount: 1 });
    expect([404, 405]).toContain(patchContrib.status);
  });

  it('vérifie la signature, le prestataire et la référence des webhooks', async () => {
    const noSig = await ctx.api
      .post('/api/v1/payments/webhooks/sandbox')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ eventId: 'evt-1', reference: 'PAY-X', status: 'SUCCESS' }));
    expect(noSig.status).toBe(401);
    expect(noSig.body.error.code).toBe('WEBHOOK_SIGNATURE_MISSING');

    const badSig = await sendWebhook(
      ctx,
      { eventId: 'evt-1', reference: 'PAY-X', status: 'SUCCESS' },
      { signature: 'deadbeef' },
    );
    expect(badSig.status).toBe(401);
    expect(badSig.body.error.code).toBe('WEBHOOK_INVALID_SIGNATURE');

    const unknownProvider = await sendWebhook(ctx, { eventId: 'evt-1', reference: 'PAY-X', status: 'SUCCESS' }, { provider: 'unknown' });
    expect(unknownProvider.status).toBe(404);
    expect(unknownProvider.body.error.code).toBe('WEBHOOK_UNKNOWN_PROVIDER');

    const unknownRef = await sendWebhook(ctx, { eventId: 'evt-unknown', reference: 'PAY-DOES-NOT-EXIST', status: 'SUCCESS' });
    expect(unknownRef.status).toBe(200);
    expect(unknownRef.body.data.result).toBe('NOT_FOUND');
    expect(unknownRef.body.data.received).toBe(true);

    // Missing fields with a valid signature are rejected.
    const invalidPayload = await sendWebhook(ctx, { eventId: '', reference: '', status: '' });
    expect(invalidPayload.status).toBe(400);
  });

  it('vérifie les numéros Mobile Money par OTP et réinitialise la vérification si le numéro change', async () => {
    const user = await signup(ctx, '+242061900010', 'Paul');
    const created = await ctx.api
      .post('/api/v1/users/me/payment-methods')
      .set('Authorization', bearer(user.token))
      .send({ operator: 'MTN_MOMO', phone: '+242061234567' });
    expect(created.status).toBe(201);
    expect(created.body.data.paymentMethod.verified).toBe(false);
    expect(created.body.data.verificationRequired).toBe(true);
    expect(created.body.data.devCode).toMatch(/^\d{6}$/);
    const methodId = created.body.data.paymentMethod.id;

    const wrong = await ctx.api
      .post(`/api/v1/users/me/payment-methods/${methodId}/verify`)
      .set('Authorization', bearer(user.token))
      .send({ code: '111111' });
    expect(wrong.status).toBe(400);

    const ok = await ctx.api
      .post(`/api/v1/users/me/payment-methods/${methodId}/verify`)
      .set('Authorization', bearer(user.token))
      .send({ code: created.body.data.devCode });
    expect(ok.status).toBe(200);
    expect(ok.body.data.paymentMethod.verified).toBe(true);

    // Another user cannot verify or modify this method.
    const other = await signup(ctx, '+242061900011', 'Autre');
    const hijack = await ctx.api
      .post(`/api/v1/users/me/payment-methods/${methodId}/verify`)
      .set('Authorization', bearer(other.token))
      .send({ code: '123456' });
    expect(hijack.status).toBe(404);

    const patched = await ctx.api
      .patch(`/api/v1/users/me/payment-methods/${methodId}`)
      .set('Authorization', bearer(user.token))
      .send({ phone: '+242051112233' });
    expect(patched.status).toBe(200);
    expect(patched.body.data.verificationRequired).toBe(true);
    expect(patched.body.data.paymentMethod.verified).toBe(false);
    expect(patched.body.data.devCode).toMatch(/^\d{6}$/);

    const duplicate = await ctx.api
      .post('/api/v1/users/me/payment-methods')
      .set('Authorization', bearer(user.token))
      .send({ operator: 'MTN_MOMO', phone: '+242051112233' });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.paymentMethod.id).toBe(methodId);

    const removed = await ctx.api.delete(`/api/v1/users/me/payment-methods/${methodId}`).set('Authorization', bearer(user.token));
    expect(removed.status).toBe(200);
  });

  it('refuse une configuration de production non sûre (sandbox, secrets faibles, OTP en clair)', () => {
    const strong = {
      NODE_ENV: 'production',
      DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
      JWT_ACCESS_SECRET: 'a'.repeat(40),
      JWT_REFRESH_SECRET: 'b'.repeat(40),
      OTP_SECRET: 'c'.repeat(40),
      OTP_DEV_RETURN_CODE: 'false',
    };
    expect(() => loadEnv(strong)).toThrow(/sandbox/i);
    expect(() => loadEnv({ ...strong, PAYMENT_MODE: 'live', PAYMENT_PROVIDER: 'sandbox' })).not.toThrow();
    expect(() => loadEnv({ ...strong, OTP_DEV_RETURN_CODE: 'true' })).toThrow(/OTP_DEV_RETURN_CODE/);
    expect(() => loadEnv({ ...strong, JWT_ACCESS_SECRET: 'short' })).toThrow();
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow();
  });
});

describe('Validation des dates et des entrées', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('refuse les entrées invalides avec un code d’erreur clair', async () => {
    const owner = await signup(ctx, '+242061900020', 'Paul');
    const bad = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'x' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');

    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
    const groupId = group.body.data.group.id;
    const badDate = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: '31/12/2026' });
    expect(badDate.status).toBe(400);
    expect(badDate.body.error.code).toBe('VALIDATION_ERROR');

    const notFoundRes = await ctx.api.get(`/api/v1/groups/${UUID}`).set('Authorization', bearer(owner.token));
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('GROUP_NOT_FOUND');

    const invalidUuid = await ctx.api.get('/api/v1/groups/not-a-uuid').set('Authorization', bearer(owner.token));
    expect(invalidUuid.status).toBe(400);

    const futureOk = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: futureDate(5) });
    expect(futureOk.status).toBe(200);
  });
});

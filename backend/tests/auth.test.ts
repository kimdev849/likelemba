import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, bearer, signup, type TestContext } from './helpers';

describe('Authentification', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('inscrit un utilisateur avec téléphone + OTP et crée la session', async () => {
    const res = await ctx.api.post('/api/v1/auth/send-otp').send({ phone: '061234567' });
    expect(res.status).toBe(200);
    expect(res.body.data.phone).toBe('+242061234567');
    expect(res.body.data.devCode).toMatch(/^\d{6}$/);

    const verify = await ctx.api
      .post('/api/v1/auth/verify-otp')
      .send({ phone: '061234567', code: res.body.data.devCode });
    expect(verify.status).toBe(200);
    expect(verify.body.data.isNewUser).toBe(true);
    expect(verify.body.data.needsProfile).toBe(true);
    expect(verify.body.data.accessToken).toBeTruthy();
    expect(verify.body.data.refreshToken).toBeTruthy();
    expect(verify.body.data.user.phoneVerified).toBe(true);

    const me = await ctx.api.get('/api/v1/auth/me').set('Authorization', bearer(verify.body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data.user.phone).toBe('+242061234567');
  });

  it('refuse un code OTP incorrect et un mauvais numéro', async () => {
    await ctx.api.post('/api/v1/auth/send-otp').send({ phone: '+242061234560' });
    const bad = await ctx.api.post('/api/v1/auth/verify-otp').send({ phone: '+242061234560', code: '000000' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_OTP');

    const invalidPhone = await ctx.api.post('/api/v1/auth/send-otp').send({ phone: 'abc' });
    expect(invalidPhone.status).toBe(400);
    expect(['INVALID_PHONE', 'VALIDATION_ERROR']).toContain(invalidPhone.body.error.code);
  });

  it('bloque après le nombre maximal de tentatives OTP', async () => {
    const phone = '+242069998877';
    const send = await ctx.api.post('/api/v1/auth/send-otp').send({ phone });
    for (let i = 0; i < 5; i += 1) {
      await ctx.api.post('/api/v1/auth/verify-otp').send({ phone, code: '000000' });
    }
    const locked = await ctx.api.post('/api/v1/auth/verify-otp').send({ phone, code: send.body.data.devCode });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
  });

  it('renouvelle la session et révoque l’ancien refresh token', async () => {
    const user = await signup(ctx, '+242061111111', 'Alice');
    const refreshed = await ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: user.refreshToken });
    expect(refreshed.status).toBe(200);
    expect(refreshed.body.data.accessToken).toBeTruthy();
    expect(refreshed.body.data.refreshToken).not.toBe(user.refreshToken);

    const replay = await ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: user.refreshToken });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('SESSION_REVOKED');

    const logout = await ctx.api.post('/api/v1/auth/logout').send({ refreshToken: refreshed.body.data.refreshToken });
    expect(logout.status).toBe(200);
    const afterLogout = await ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: refreshed.body.data.refreshToken });
    expect(afterLogout.status).toBe(401);
  });

  it('refuse les routes protégées sans jeton et les comptes suspendus', async () => {
    const anon = await ctx.api.get('/api/v1/users/me');
    expect(anon.status).toBe(401);

    const user = await signup(ctx, '+242061222222', 'Bob');
    await ctx.db.query(`UPDATE users SET status = 'SUSPENDED' WHERE id = $1`, [user.id]);
    const blocked = await ctx.api.get('/api/v1/users/me').set('Authorization', bearer(user.token));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('modifie le numéro de téléphone uniquement après vérification OTP du nouveau numéro', async () => {
    const user = await signup(ctx, '+242061333333', 'Carla');
    const request = await ctx.api
      .post('/api/v1/users/me/phone/request')
      .set('Authorization', bearer(user.token))
      .send({ newPhone: '+242061444444' });
    expect(request.status).toBe(200);
    expect(request.body.data.devCode).toMatch(/^\d{6}$/);

    const wrong = await ctx.api
      .post('/api/v1/users/me/phone/confirm')
      .set('Authorization', bearer(user.token))
      .send({ newPhone: '+242061444444', code: '111111' });
    expect(wrong.status).toBe(400);

    const confirm = await ctx.api
      .post('/api/v1/users/me/phone/confirm')
      .set('Authorization', bearer(user.token))
      .send({ newPhone: '+242061444444', code: request.body.data.devCode });
    expect(confirm.status).toBe(200);
    expect(confirm.body.data.user.phone).toBe('+242061444444');

    const audits = await ctx.db.query<any>(`SELECT action FROM audit_logs WHERE actor_id = $1`, [user.id]);
    expect(audits.rows.map((r) => r.action)).toContain('PHONE_CHANGED');
  });
});

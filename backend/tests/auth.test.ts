import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, bearer, signup, TEST_PASSWORD, type TestContext } from './helpers';

describe('Authentification', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('inscrit avec téléphone + OTP simulé puis connecte avec mot de passe sans SMS', async () => {
    const send = await ctx.api
      .post('/api/v1/auth/send-otp')
      .send({ phone: '061234567', intent: 'SIGNUP', password: TEST_PASSWORD });
    expect(send.status).toBe(200);
    expect(send.body.data.phone).toBe('+242061234567');
    expect(send.body.data.devCode).toMatch(/^\d{6}$/);
    expect(send.body.data.message).toMatch(/Mode test/);

    const verify = await ctx.api.post('/api/v1/auth/verify-otp').send({
      phone: '061234567',
      code: send.body.data.devCode,
      intent: 'SIGNUP',
      firstName: 'Alice',
      lastName: 'Mbo',
      password: TEST_PASSWORD,
    });
    expect(verify.status).toBe(200);
    expect(verify.body.data.isNewUser).toBe(true);
    expect(verify.body.data.needsProfile).toBe(false);
    expect(verify.body.data.user.firstName).toBe('Alice');
    expect(verify.body.data.user.lastName).toBe('Mbo');
    expect(verify.body.data.accessToken).toBeTruthy();
    expect(verify.body.data.refreshToken).toBeTruthy();
    expect(verify.body.data.user.phoneVerified).toBe(true);

    // Password is stored as a scrypt hash, never in clear text.
    const stored = await ctx.db.query<any>('SELECT password_hash FROM users WHERE phone = $1', ['+242061234567']);
    expect(stored.rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(stored.rows[0].password_hash).not.toContain(TEST_PASSWORD);

    const me = await ctx.api.get('/api/v1/auth/me').set('Authorization', bearer(verify.body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data.user.phone).toBe('+242061234567');

    // Login: phone + password only, no OTP.
    const login = await ctx.api.post('/api/v1/auth/login').send({ phone: '061234567', password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.isNewUser).toBe(false);
    expect(login.body.data.user.id).toBe(verify.body.data.user.id);
    expect(login.body.data.accessToken).toBeTruthy();
    const home = await ctx.api.get('/api/v1/me/home').set('Authorization', bearer(login.body.data.accessToken));
    expect(home.status).toBe(200);

    const wrongPassword = await ctx.api.post('/api/v1/auth/login').send({ phone: '061234567', password: 'WrongPass123' });
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknownPhone = await ctx.api.post('/api/v1/auth/login').send({ phone: '069999999', password: TEST_PASSWORD });
    expect(unknownPhone.status).toBe(401);
    expect(unknownPhone.body.error.code).toBe('INVALID_CREDENTIALS');

    // OTP is refused for login.
    const otpLogin = await ctx.api.post('/api/v1/auth/send-otp').send({ phone: '061234567', intent: 'LOGIN' });
    expect(otpLogin.status).toBe(400);
    expect(otpLogin.body.error.code).toBe('LOGIN_WITH_PASSWORD');
  });

  it('refuse un compte en double et ne consomme pas le code deux fois', async () => {
    const phone = '062345678';
    const signupSend = await ctx.api
      .post('/api/v1/auth/send-otp')
      .send({ phone, intent: 'SIGNUP', password: TEST_PASSWORD });
    expect(signupSend.status).toBe(200);

    const payload = {
      phone,
      code: signupSend.body.data.devCode,
      intent: 'SIGNUP',
      firstName: 'Paul',
      lastName: 'Mbo',
      password: TEST_PASSWORD,
    };
    const signupVerify = await ctx.api.post('/api/v1/auth/verify-otp').send(payload);
    expect(signupVerify.status).toBe(200);
    expect(signupVerify.body.data.isNewUser).toBe(true);

    const duplicate = await ctx.api
      .post('/api/v1/auth/send-otp')
      .send({ phone, intent: 'SIGNUP', password: TEST_PASSWORD });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('PHONE_ALREADY_REGISTERED');

    const replay = await ctx.api.post('/api/v1/auth/verify-otp').send(payload);
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe('PHONE_ALREADY_REGISTERED');

    const users = await ctx.db.query<any>('SELECT id FROM users WHERE phone = $1', ['+242062345678']);
    expect(users.rows).toHaveLength(1);
  });

  it('refuse un code OTP incorrect ou expiré, et un mauvais numéro', async () => {
    const phone = '+242061234560';
    await ctx.api.post('/api/v1/auth/send-otp').send({ phone, intent: 'SIGNUP', password: TEST_PASSWORD });
    const bad = await ctx.api.post('/api/v1/auth/verify-otp').send({
      phone,
      code: '000000',
      intent: 'SIGNUP',
      firstName: 'Test',
      lastName: 'User',
      password: TEST_PASSWORD,
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_OTP');

    const expiredPhone = '+242061234561';
    const sendExpired = await ctx.api
      .post('/api/v1/auth/send-otp')
      .send({ phone: expiredPhone, intent: 'SIGNUP', password: TEST_PASSWORD });
    await ctx.db.query(`UPDATE otp_codes SET expires_at = now() - interval '1 minute' WHERE phone = $1`, [
      '+242061234561',
    ]);
    const expired = await ctx.api.post('/api/v1/auth/verify-otp').send({
      phone: expiredPhone,
      code: sendExpired.body.data.devCode,
      intent: 'SIGNUP',
      firstName: 'Test',
      lastName: 'User',
      password: TEST_PASSWORD,
    });
    expect(expired.status).toBe(400);
    expect(expired.body.error.code).toBe('OTP_EXPIRED');

    // Signup needs names and password.
    const missing = await ctx.api.post('/api/v1/auth/verify-otp').send({ phone, code: '123456', intent: 'SIGNUP' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_ERROR');

    const invalidPhone = await ctx.api.post('/api/v1/auth/send-otp').send({ phone: 'abc' });
    expect(invalidPhone.status).toBe(400);
    expect(['INVALID_PHONE', 'VALIDATION_ERROR']).toContain(invalidPhone.body.error.code);
  });

  it('bloque après le nombre maximal de tentatives OTP', async () => {
    const phone = '+242069998877';
    const send = await ctx.api
      .post('/api/v1/auth/send-otp')
      .send({ phone, intent: 'SIGNUP', password: TEST_PASSWORD });
    const base = {
      phone,
      intent: 'SIGNUP',
      firstName: 'Test',
      lastName: 'User',
      password: TEST_PASSWORD,
    };
    for (let i = 0; i < 5; i += 1) {
      await ctx.api.post('/api/v1/auth/verify-otp').send({ ...base, code: '000000' });
    }
    const locked = await ctx.api
      .post('/api/v1/auth/verify-otp')
      .send({ ...base, code: send.body.data.devCode });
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

    const login = await ctx.api.post('/api/v1/auth/login').send({ phone: '+242061222222', password: TEST_PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe('ACCOUNT_SUSPENDED');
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

    // A code can be used only once.
    const reuse = await ctx.api
      .post('/api/v1/users/me/phone/confirm')
      .set('Authorization', bearer(user.token))
      .send({ newPhone: '+242061444444', code: request.body.data.devCode });
    expect(reuse.status).toBe(400);
    expect(reuse.body.error.code).toBe('OTP_NOT_FOUND');

    const audits = await ctx.db.query<any>(`SELECT action FROM audit_logs WHERE actor_id = $1`, [user.id]);
    expect(audits.rows.map((r) => r.action)).toContain('PHONE_CHANGED');
  });

  it('crée, fait tourner et révoque les sessions en base', async () => {
    const user = await signup(ctx, '+242061555555', 'Dora');
    const liveSessions = () =>
      ctx.db.query<any>('SELECT * FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
    const revokedSessions = () =>
      ctx.db.query<any>('SELECT * FROM sessions WHERE user_id = $1 AND revoked_at IS NOT NULL', [user.id]);

    // Signup creates one live session.
    expect((await liveSessions()).rows).toHaveLength(1);
    expect((await liveSessions()).rows[0].refresh_token_hash).toMatch(/^[0-9a-f]{64}$/);

    // Login adds a second live session.
    const login = await ctx.api
      .post('/api/v1/auth/login')
      .send({ phone: '+242061555555', password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    expect((await liveSessions()).rows).toHaveLength(2);

    // Refresh rotates: the old session is revoked and a new one is created.
    const refreshed = await ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: login.body.data.refreshToken });
    expect(refreshed.status).toBe(200);
    expect((await liveSessions()).rows).toHaveLength(2);
    expect((await revokedSessions()).rows).toHaveLength(1);

    // Logout revokes the current session.
    const logout = await ctx.api
      .post('/api/v1/auth/logout')
      .send({ refreshToken: refreshed.body.data.refreshToken });
    expect(logout.status).toBe(200);
    expect((await liveSessions()).rows).toHaveLength(1);
    expect((await revokedSessions()).rows).toHaveLength(2);
  });

  it('refuse un jeton d’accès expiré ou invalide et un jeton d’accès utilisé comme refresh', async () => {
    const user = await signup(ctx, '+242061666666', 'Eli');
    const expired = jwt.sign({ sub: user.id, role: 'MEMBER', typ: 'access' }, ctx.env.jwtAccessSecret, {
      algorithm: 'HS256',
      expiresIn: -10,
    });

    const expiredRes = await ctx.api.get('/api/v1/me/home').set('Authorization', bearer(expired));
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('INVALID_TOKEN');

    const wrongType = await ctx.api.get('/api/v1/me/home').set('Authorization', bearer(user.refreshToken));
    expect(wrongType.status).toBe(401);
    expect(wrongType.body.error.code).toBe('INVALID_TOKEN');

    const asRefresh = await ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: user.token });
    expect(asRefresh.status).toBe(401);
    expect(asRefresh.body.error.code).toBe('INVALID_REFRESH_TOKEN');

    const malformed = await ctx.api.get('/api/v1/users/me').set('Authorization', 'Basic abc');
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe('UNAUTHORIZED');
  });

  it('ne laisse qu’un seul rafraîchissement gagner avec le même jeton', async () => {
    const user = await signup(ctx, '+242061777777', 'Flo');
    const [a, b] = await Promise.all([
      ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: user.refreshToken }),
      ctx.api.post('/api/v1/auth/refresh').send({ refreshToken: user.refreshToken }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 401]);
    const live = await ctx.db.query<any>('SELECT * FROM sessions WHERE user_id = $1 AND revoked_at IS NULL', [user.id]);
    expect(live.rows).toHaveLength(1);
  });

  it('répond 404 pour une route d’authentification inconnue au lieu de 401', async () => {
    const unknown = await ctx.api.post('/api/v1/auth/login-unknown').send({});
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});

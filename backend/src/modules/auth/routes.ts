import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import type { RequestHandler } from 'express';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import type { RateLimiters } from '../../middleware/rate-limit';
import { writeAudit } from '../../shared/events';
import { conflict, forbidden, notFound } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { normalizePhone } from '../../shared/phone';
import { issueOtp, verifyOtp } from './otp';
import { createSessionTokens, revokeAllSessions, revokeSessionByToken, rotateRefreshToken } from './tokens';
import { ensureNotificationPreferences, findUserById, serializeUser, type UserRow } from '../users/serialize';

const phoneSchema = z.object({
  phone: z.string().min(6).max(25),
  countryCode: z.string().length(2).optional(),
  // Optional for backward compatibility: SIGNUP refuses existing accounts, LOGIN refuses unknown numbers.
  intent: z.enum(['SIGNUP', 'LOGIN']).optional(),
});

const sendOtpSchema = phoneSchema;

const verifyOtpSchema = phoneSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Le code doit contenir 6 chiffres.'),
  deviceInfo: z.string().max(200).optional(),
});

export function createAuthRouter(deps: AppDeps, requireAuth: RequestHandler, limiters: RateLimiters): Router {
  const { db, env } = deps;
  const router = Router();

  router.post(
    '/send-otp',
    limiters.otpSend,
    validate({ body: sendOtpSchema }),
    asyncHandler(async (req, res) => {
      const { phone, countryCode, intent } = req.body;
      const normalized = normalizePhone(phone, countryCode || 'CG');
      const existing = await db
        .query<{ id: string }>('SELECT id FROM users WHERE phone = $1', [normalized])
        .then((r) => r.rows[0]);
      if (intent === 'SIGNUP' && existing) {
        throw conflict('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit. Connectez-vous.');
      }
      if (intent === 'LOGIN' && !existing) {
        throw notFound('ACCOUNT_NOT_FOUND', 'Aucun compte avec ce numéro. Inscrivez-vous.');
      }
      const { code, expiresInSeconds } = await issueOtp(db, env, { phone: normalized, purpose: 'AUTH' });
      send(res, {
        phone: normalized,
        expiresInSeconds,
        message: 'Un code de vérification a été envoyé.',
        ...(env.otpDevReturnCode && !env.isProduction ? { devCode: code } : {}),
      });
    }),
  );

  router.post(
    '/verify-otp',
    limiters.otpVerify,
    validate({ body: verifyOtpSchema }),
    asyncHandler(async (req, res) => {
      const { phone, countryCode, code, deviceInfo, intent } = req.body;
      const normalized = normalizePhone(phone, countryCode || 'CG');
      await verifyOtp(db, env, { phone: normalized, purpose: 'AUTH', code });

      const result = await db.tx(async (tx) => {
        let user = await tx
          .query<UserRow>('SELECT * FROM users WHERE phone = $1', [normalized])
          .then((r) => r.rows[0]);
        let isNewUser = false;
        if (!user) {
          if (intent === 'LOGIN') {
            throw notFound('ACCOUNT_NOT_FOUND', 'Aucun compte avec ce numéro. Inscrivez-vous.');
          }
          const inserted = await tx.query<UserRow>(
            `INSERT INTO users (id, phone, phone_verified_at, country_code, role, status)
             VALUES ($1, $2, now(), $3, 'MEMBER', 'ACTIVE') RETURNING *`,
            [newId(), normalized, (countryCode || 'CG').toUpperCase()],
          );
          user = inserted.rows[0];
          isNewUser = true;
          await ensureNotificationPreferences(tx, user.id);
          await writeAudit(tx, {
            actorId: user.id,
            action: 'USER_REGISTERED',
            entityType: 'user',
            entityId: user.id,
            newValue: { phone: normalized },
          });
        } else if (intent === 'SIGNUP') {
          throw conflict('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit. Connectez-vous.');
        }
        if (user.status === 'SUSPENDED') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu.');
        if (user.status !== 'ACTIVE') throw forbidden('ACCOUNT_INACTIVE', 'Ce compte n’est pas actif.');
        await tx.query('UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, now()) WHERE id = $1', [user.id]);
        const tokens = await createSessionTokens(tx, env, { id: user.id, role: user.role }, {
          deviceInfo: deviceInfo ?? req.header('user-agent') ?? null,
          ip: req.ip ?? null,
        });
        return { user, tokens, isNewUser };
      });

      send(res, {
        accessToken: result.tokens.accessToken,
        refreshToken: result.tokens.refreshToken,
        accessTokenExpiresIn: result.tokens.accessTokenExpiresIn,
        refreshTokenExpiresIn: result.tokens.refreshTokenExpiresIn,
        user: serializeUser(result.user),
        isNewUser: result.isNewUser,
        needsProfile: !result.user.first_name || !result.user.last_name,
      });
    }),
  );

  router.post(
    '/refresh',
    validate({ body: z.object({ refreshToken: z.string().min(10) }) }),
    asyncHandler(async (req, res) => {
      const tokens = await rotateRefreshToken(db, env, req.body.refreshToken, {
        deviceInfo: req.header('user-agent') ?? null,
        ip: req.ip ?? null,
      });
      send(res, {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        accessTokenExpiresIn: tokens.accessTokenExpiresIn,
        refreshTokenExpiresIn: tokens.refreshTokenExpiresIn,
      });
    }),
  );

  router.post(
    '/logout',
    validate({ body: z.object({ refreshToken: z.string().min(10) }) }),
    asyncHandler(async (req, res) => {
      await revokeSessionByToken(db, env, req.body.refreshToken);
      send(res, { ok: true });
    }),
  );

  router.post(
    '/logout-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = getAuthUser(req);
      await revokeAllSessions(db, user.id);
      await writeAudit(db, {
        actorId: user.id,
        action: 'LOGOUT_ALL_SESSIONS',
        entityType: 'user',
        entityId: user.id,
      });
      send(res, { ok: true });
    }),
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const authUser = getAuthUser(req);
      const user = await findUserById(db, authUser.id);
      if (!user) throw forbidden('ACCOUNT_NOT_FOUND', 'Compte introuvable.');
      send(res, { user: serializeUser(user) });
    }),
  );

  return router;
}

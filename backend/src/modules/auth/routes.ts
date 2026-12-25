import { Router } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import type { RequestHandler } from 'express';
import { getAuthUser } from '../../middleware/auth';
import { queryOne } from '../../database/sql';
import { validate } from '../../middleware/validate';
import type { RateLimiters } from '../../middleware/rate-limit';
import { writeAudit } from '../../shared/events';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { normalizePhone } from '../../shared/phone';
import { issueOtp, verifyOtp } from './otp';
import { hashPassword, PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, verifyPassword } from './password';
import { createSessionTokens, revokeAllSessions, revokeSessionByToken, rotateRefreshToken } from './tokens';
import { ensureNotificationPreferences, findUserById, serializeUser, type UserRow } from '../users/serialize';

const phoneSchema = z.object({
  phone: z.string().min(6).max(25),
  countryCode: z.string().length(2).optional(),
});

const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères.`)
  .max(PASSWORD_MAX_LENGTH, 'Le mot de passe est trop long.');

const profileNameSchema = z.string().trim().min(1, 'Ce champ est obligatoire.').max(60);

// OTP is only used to create an account (signup). Login uses phone + password.
const sendOtpSchema = phoneSchema
  .extend({
    intent: z.enum(['SIGNUP', 'LOGIN']).optional(),
    password: passwordSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.intent === 'SIGNUP' && !value.password) {
      ctx.addIssue({ code: 'custom', path: ['password'], message: 'Le mot de passe est requis.' });
    }
  });

const verifyOtpSchema = phoneSchema.extend({
  code: z.string().regex(/^\d{6}$/, 'Le code doit contenir 6 chiffres.'),
  deviceInfo: z.string().max(200).optional(),
  intent: z.enum(['SIGNUP', 'LOGIN']).optional(),
  firstName: profileNameSchema.optional(),
  lastName: profileNameSchema.optional(),
  password: passwordSchema.optional(),
});

// Login accepts a phone number or an e-mail address, with a password. No SMS code.
const loginSchema = z
  .object({
    identifier: z.string().trim().min(3).max(120).optional(),
    phone: z.string().min(6).max(25).optional(),
    countryCode: z.string().length(2).optional(),
    email: z.string().trim().max(120).optional(),
    password: z.string().min(1, 'Le mot de passe est requis.').max(200),
  })
  .refine((v) => Boolean(v.identifier || v.phone || v.email), {
    message: 'Numéro de téléphone ou e-mail requis.',
    path: ['identifier'],
  });

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const LOGIN_WITH_PASSWORD_MESSAGE =
  'La connexion se fait avec votre numéro (ou votre e-mail) et votre mot de passe, sans code SMS.';

export function createAuthRouter(deps: AppDeps, requireAuth: RequestHandler, limiters: RateLimiters): Router {
  const { db, env } = deps;
  const router = Router();

  // --- Signup: phone + OTP (SMS simulated in test mode) ---
  router.post(
    '/send-otp',
    limiters.otpSend,
    validate({ body: sendOtpSchema }),
    asyncHandler(async (req, res) => {
      const { phone, countryCode, intent } = req.body;
      if (intent === 'LOGIN') {
        throw badRequest('LOGIN_WITH_PASSWORD', LOGIN_WITH_PASSWORD_MESSAGE);
      }
      const normalized = normalizePhone(phone, countryCode || 'CG');
      if (intent === 'SIGNUP') {
        const existing = await db
          .query<{ id: string }>('SELECT id FROM users WHERE phone = $1', [normalized])
          .then((r) => r.rows[0]);
        if (existing) {
          throw conflict('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit. Connectez-vous.');
        }
      }
      const { code, expiresInSeconds } = await issueOtp(db, env, { phone: normalized, purpose: 'AUTH' });
      send(res, {
        phone: normalized,
        expiresInSeconds,
        message:
          env.smsProvider === 'console' && !env.isProduction
            ? 'Mode test : aucun SMS réel envoyé. Utilisez le code de test affiché.'
            : 'Un code de vérification vous a été envoyé par SMS.',
        ...(env.otpDevReturnCode && !env.isProduction ? { devCode: code } : {}),
      });
    }),
  );

  router.post(
    '/verify-otp',
    limiters.otpVerify,
    validate({ body: verifyOtpSchema }),
    asyncHandler(async (req, res) => {
      const { phone, countryCode, code, deviceInfo, intent, firstName, lastName, password } = req.body;
      if (intent === 'LOGIN') {
        throw badRequest('LOGIN_WITH_PASSWORD', LOGIN_WITH_PASSWORD_MESSAGE);
      }
      const normalized = normalizePhone(phone, countryCode || 'CG');

      const missing: Array<{ field: string; message: string }> = [];
      if (!firstName) missing.push({ field: 'firstName', message: 'Le prénom est requis.' });
      if (!lastName) missing.push({ field: 'lastName', message: 'Le nom est requis.' });
      if (!password) missing.push({ field: 'password', message: 'Le mot de passe est requis.' });
      if (missing.length > 0 || !password || !firstName || !lastName) {
        throw badRequest('VALIDATION_ERROR', 'Prénom, nom et mot de passe sont requis pour créer un compte.', missing);
      }

      // Check before consuming the OTP code.
      const existing = await db
        .query<{ id: string }>('SELECT id FROM users WHERE phone = $1', [normalized])
        .then((r) => r.rows[0]);
      if (existing) {
        throw conflict('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit. Connectez-vous.');
      }

      await verifyOtp(db, env, { phone: normalized, purpose: 'AUTH', code });
      const passwordHash = await hashPassword(password);

      const result = await db.tx(async (tx) => {
        let inserted;
        try {
          inserted = await tx.query<UserRow>(
            `INSERT INTO users (id, phone, phone_verified_at, country_code, role, status, first_name, last_name, password_hash)
             VALUES ($1, $2, now(), $3, 'MEMBER', 'ACTIVE', $4, $5, $6) RETURNING *`,
            [newId(), normalized, (countryCode || 'CG').toUpperCase(), firstName, lastName, passwordHash],
          );
        } catch (err) {
          if ((err as { code?: string })?.code === '23505') {
            throw conflict('PHONE_ALREADY_REGISTERED', 'Ce numéro est déjà inscrit. Connectez-vous.');
          }
          throw err;
        }
        const user = inserted.rows[0];
        await ensureNotificationPreferences(tx, user.id);
        await writeAudit(tx, {
          actorId: user.id,
          action: 'USER_REGISTERED',
          entityType: 'user',
          entityId: user.id,
          newValue: { phone: normalized },
        });
        const tokens = await createSessionTokens(tx, env, { id: user.id, role: user.role }, {
          deviceInfo: deviceInfo ?? req.header('user-agent') ?? null,
          ip: req.ip ?? null,
        });
        return { user, tokens };
      });

      send(res, {
        accessToken: result.tokens.accessToken,
        refreshToken: result.tokens.refreshToken,
        accessTokenExpiresIn: result.tokens.accessTokenExpiresIn,
        refreshTokenExpiresIn: result.tokens.refreshTokenExpiresIn,
        user: serializeUser(result.user),
        isNewUser: true,
        needsProfile: !result.user.first_name || !result.user.last_name,
      });
    }),
  );

  // --- Login: phone + password, no SMS and no OTP ---
  router.post(
    '/login',
    limiters.login,
    validate({ body: loginSchema }),
    asyncHandler(async (req, res) => {
      const raw = String(req.body.identifier ?? req.body.email ?? req.body.phone ?? '').trim();
      const isEmail = raw.includes('@');
      let user: (UserRow & { password_hash: string | null }) | undefined;
      if (isEmail) {
        const email = raw.toLowerCase();
        if (!EMAIL_PATTERN.test(email)) {
          throw badRequest('INVALID_EMAIL', 'Adresse e-mail invalide.');
        }
        user = await db
          .query<UserRow & { password_hash: string | null }>('SELECT * FROM users WHERE lower(email) = $1', [email])
          .then((r) => r.rows[0]);
      } else {
        const normalized = normalizePhone(raw, req.body.countryCode || 'CG');
        user = await db
          .query<UserRow & { password_hash: string | null }>('SELECT * FROM users WHERE phone = $1', [normalized])
          .then((r) => r.rows[0]);
      }
      if (!user) {
        throw unauthorized('INVALID_CREDENTIALS', 'Numéro, e-mail ou mot de passe incorrect.');
      }
      if (!user.password_hash) {
        throw unauthorized(
          'PASSWORD_NOT_SET',
          "Ce compte n'a pas de mot de passe. Créez un nouveau compte ou contactez le support.",
        );
      }
      const valid = await verifyPassword(req.body.password, user.password_hash);
      if (!valid) {
        throw unauthorized('INVALID_CREDENTIALS', 'Numéro, e-mail ou mot de passe incorrect.');
      }
      if (user.status === 'SUSPENDED') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu.');
      if (user.status !== 'ACTIVE') throw forbidden('ACCOUNT_INACTIVE', 'Ce compte n’est pas actif.');

      const tokens = await createSessionTokens(db, env, { id: user.id, role: user.role }, {
        deviceInfo: req.header('user-agent') ?? null,
        ip: req.ip ?? null,
      });
      send(res, {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        accessTokenExpiresIn: tokens.accessTokenExpiresIn,
        refreshTokenExpiresIn: tokens.refreshTokenExpiresIn,
        user: serializeUser(user),
        isNewUser: false,
        needsProfile: !user.first_name || !user.last_name,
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

  // --- Update own account (email and/or password) ---
  const updateMeSchema = z
    .object({
      currentPassword: z.string().min(1, 'Le mot de passe actuel est requis.').max(200),
      email: z.union([z.string().trim().max(120).email('Adresse e-mail invalide.'), z.null()]).optional(),
      newPassword: passwordSchema.optional(),
    })
    .refine((v) => v.email !== undefined || v.newPassword !== undefined, {
      message: 'Aucune modification fournie.',
    });

  router.patch(
    '/me',
    requireAuth,
    validate({ body: updateMeSchema }),
    asyncHandler(async (req, res) => {
      const authUser = getAuthUser(req);
      const { currentPassword, email, newPassword } = req.body;
      await db.tx(async (tx) => {
        const row = await tx.query<UserRow & { password_hash: string | null }>(
          'SELECT * FROM users WHERE id = $1 FOR UPDATE',
          [authUser.id],
        );
        const user = row.rows[0];
        if (!user) throw forbidden('ACCOUNT_NOT_FOUND', 'Compte introuvable.');
        if (user.status === 'DELETED') throw conflict('USER_DELETED', 'Ce compte est supprimé.');
        if (!user.password_hash) {
          throw badRequest('PASSWORD_NOT_SET', "Ce compte n'a pas de mot de passe.");
        }
        const valid = await verifyPassword(currentPassword, user.password_hash);
        if (!valid) {
          throw unauthorized('INVALID_CREDENTIALS', 'Mot de passe actuel incorrect.');
        }
        const oldEmail = user.email ?? null;
        const newEmail = email === undefined ? oldEmail : email === null ? null : String(email).trim().toLowerCase();
        if (newEmail !== null && newEmail !== oldEmail) {
          const taken = await queryOne<{ id: string }>(
            tx,
            'SELECT id FROM users WHERE lower(email) = $1 AND id <> $2',
            [newEmail, authUser.id],
          );
          if (taken) throw conflict('EMAIL_ALREADY_USED', 'Cette adresse e-mail est déjà utilisée par un autre compte.');
        }
        const newPasswordHash = newPassword ? await hashPassword(newPassword) : user.password_hash;
        await tx.query(
          'UPDATE users SET email = $2, password_hash = $3, updated_at = now() WHERE id = $1',
          [authUser.id, newEmail, newPasswordHash],
        );
        await writeAudit(tx, {
          actorId: authUser.id,
          action: 'SELF_ACCOUNT_UPDATED',
          entityType: 'user',
          entityId: authUser.id,
          oldValue: { email: oldEmail, passwordChanged: false },
          newValue: { email: newEmail, passwordChanged: Boolean(newPassword) },
        });
      });
      const updated = await findUserById(db, authUser.id);
      if (!updated) throw forbidden('ACCOUNT_NOT_FOUND', 'Compte introuvable.');
      send(res, { user: serializeUser(updated) });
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

  // An unknown /auth/* path must answer 404. Without this, the request falls
  // through to routers mounted on /api/v1 that require auth and would answer
  // 401 "Authentification requise." for a route that does not exist.
  router.use((_req, _res, next) => next(notFound('ROUTE_NOT_FOUND', 'Route introuvable.')));

  return router;
}

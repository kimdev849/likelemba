import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import type { RateLimiters } from '../../middleware/rate-limit';
import { validate } from '../../middleware/validate';
import { notify, writeAudit } from '../../shared/events';
import { badRequest, conflict, notFound } from '../../shared/errors';
import { asyncHandler, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { normalizePhone, OPERATORS } from '../../shared/phone';
import { issueOtp, verifyOtp } from '../auth/otp';
import {
  createPaymentMethod,
  ensureNotificationPreferences,
  findUserById,
  listPaymentMethods,
  serializePaymentMethod,
  serializeUser,
} from './serialize';

const operatorSchema = z.enum(OPERATORS as [string, ...string[]]);

const patchMeSchema = z
  .object({
    firstName: z.string().trim().min(1).max(60).optional(),
    lastName: z.string().trim().min(1).max(60).optional(),
    avatarUrl: z.string().url().max(500).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification fournie.' });

const paymentMethodSchema = z.object({
  operator: operatorSchema,
  phone: z.string().min(6).max(25),
  countryCode: z.string().length(2).optional(),
});

const prefsSchema = z
  .object({
    reminders: z.boolean().optional(),
    payments: z.boolean().optional(),
    payouts: z.boolean().optional(),
    invitations: z.boolean().optional(),
    announcements: z.boolean().optional(),
    security: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune préférence fournie.' });

export function createUsersRouter(deps: AppDeps, requireAuth: RequestHandler, limiters: RateLimiters): Router {
  const { db, env } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/me',
    asyncHandler(async (req, res) => {
      const user = await findUserById(db, getAuthUser(req).id);
      if (!user) throw notFound('USER_NOT_FOUND', 'Compte introuvable.');
      send(res, { user: serializeUser(user) });
    }),
  );

  router.patch(
    '/me',
    validate({ body: patchMeSchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { firstName, lastName, avatarUrl } = req.body;
      const updated = await db.tx(async (tx) => {
        const before = await findUserById(tx, auth.id);
        if (!before) throw notFound('USER_NOT_FOUND', 'Compte introuvable.');
        const row = await tx.query(
          `UPDATE users SET
             first_name = COALESCE($2, first_name),
             last_name = COALESCE($3, last_name),
             avatar_url = CASE WHEN $4::boolean THEN $5 ELSE avatar_url END,
             updated_at = now()
           WHERE id = $1 RETURNING *`,
          [auth.id, firstName ?? null, lastName ?? null, avatarUrl !== undefined, avatarUrl ?? null],
        );
        return row.rows[0];
      });
      send(res, { user: serializeUser(updated as any) });
    }),
  );

  // --- Phone change (verified with OTP on the new number) ---
  router.post(
    '/me/phone/request',
    limiters.otpSend,
    validate({ body: z.object({ newPhone: z.string().min(6).max(25), countryCode: z.string().length(2).optional() }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const newPhone = normalizePhone(req.body.newPhone, req.body.countryCode || 'CG');
      if (newPhone === auth.phone) throw badRequest('SAME_PHONE', 'C’est déjà ton numéro actuel.');
      const existing = await db.query('SELECT id FROM users WHERE phone = $1 AND id <> $2', [newPhone, auth.id]);
      if (existing.rows.length > 0) throw conflict('PHONE_IN_USE', 'Ce numéro est déjà utilisé par un autre compte.');
      const { code, expiresInSeconds } = await issueOtp(db, env, { phone: newPhone, purpose: 'PHONE_CHANGE' });
      send(res, {
        phone: newPhone,
        expiresInSeconds,
        ...(env.otpDevReturnCode && !env.isProduction ? { devCode: code } : {}),
      });
    }),
  );

  router.post(
    '/me/phone/confirm',
    limiters.otpVerify,
    validate({ body: z.object({ newPhone: z.string().min(6).max(25), code: z.string().regex(/^\d{6}$/) }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const newPhone = normalizePhone(req.body.newPhone, 'CG');
      await verifyOtp(db, env, { phone: newPhone, purpose: 'PHONE_CHANGE', code: req.body.code });
      const updated = await db.tx(async (tx) => {
        const existing = await tx.query('SELECT id FROM users WHERE phone = $1 AND id <> $2', [newPhone, auth.id]);
        if (existing.rows.length > 0) throw conflict('PHONE_IN_USE', 'Ce numéro est déjà utilisé par un autre compte.');
        const row = await tx.query(
          'UPDATE users SET phone = $2, phone_verified_at = now(), updated_at = now() WHERE id = $1 RETURNING *',
          [auth.id, newPhone],
        );
        await writeAudit(tx, {
          actorId: auth.id,
          action: 'PHONE_CHANGED',
          entityType: 'user',
          entityId: auth.id,
          oldValue: { phone: auth.phone },
          newValue: { phone: newPhone },
        });
        await notify(tx, env, {
          userId: auth.id,
          type: 'SECURITY_ALERT',
          title: 'Numéro de téléphone modifié',
          message: 'Ton numéro de téléphone a été modifié avec succès.',
          titleEn: 'Phone number changed',
          messageEn: 'Your phone number was changed successfully.',
        });
        return row.rows[0];
      });
      send(res, { user: serializeUser(updated as any) });
    }),
  );

  // --- Notification preferences ---
  router.get(
    '/me/notification-preferences',
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      await ensureNotificationPreferences(db, auth.id);
      const row = (await db.query('SELECT * FROM notification_preferences WHERE user_id = $1', [auth.id])).rows[0] as any;
      send(res, {
        preferences: {
          reminders: row.reminders,
          payments: row.payments,
          payouts: row.payouts,
          invitations: row.invitations,
          announcements: row.announcements,
          security: row.security,
        },
      });
    }),
  );

  router.patch(
    '/me/notification-preferences',
    validate({ body: prefsSchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      await ensureNotificationPreferences(db, auth.id);
      const p = req.body;
      const row = (
        await db.query(
          `UPDATE notification_preferences SET
             reminders = COALESCE($2, reminders),
             payments = COALESCE($3, payments),
             payouts = COALESCE($4, payouts),
             invitations = COALESCE($5, invitations),
             announcements = COALESCE($6, announcements),
             security = COALESCE($7, security)
           WHERE user_id = $1 RETURNING *`,
          [auth.id, p.reminders ?? null, p.payments ?? null, p.payouts ?? null, p.invitations ?? null, p.announcements ?? null, p.security ?? null],
        )
      ).rows[0] as any;
      send(res, {
        preferences: {
          reminders: row.reminders,
          payments: row.payments,
          payouts: row.payouts,
          invitations: row.invitations,
          announcements: row.announcements,
          security: row.security,
        },
      });
    }),
  );

  // --- Mobile Money payment methods ---
  router.get(
    '/me/payment-methods',
    asyncHandler(async (req, res) => {
      send(res, { paymentMethods: await listPaymentMethods(db, getAuthUser(req).id) });
    }),
  );

  router.post(
    '/me/payment-methods',
    limiters.otpSend,
    validate({ body: paymentMethodSchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const phone = normalizePhone(req.body.phone, req.body.countryCode || 'CG');
      const result = await db.tx(async (tx) => {
        const { method, created } = await createPaymentMethod(tx, auth.id, {
          operator: req.body.operator,
          phone,
        });
        if (!created) return { method, created, devCode: undefined as string | undefined };
        const { code } = await issueOtp(tx, env, { phone, purpose: 'PAYMENT_METHOD' });
        return { method, created, devCode: env.otpDevReturnCode && !env.isProduction ? code : undefined };
      });
      send(
        res,
        {
          paymentMethod: serializePaymentMethod(result.method),
          verificationRequired: !result.method.verified_at,
          ...(result.devCode ? { devCode: result.devCode } : {}),
        },
        result.created ? 201 : 200,
      );
    }),
  );

  router.post(
    '/me/payment-methods/:methodId/verify',
    limiters.otpVerify,
    validate({
      params: z.object({ methodId: z.string().uuid() }),
      body: z.object({ code: z.string().regex(/^\d{6}$/) }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const method = (
        await db.query('SELECT * FROM payment_methods WHERE id = $1 AND user_id = $2', [req.params.methodId, auth.id])
      ).rows[0] as any;
      if (!method) throw notFound('PAYMENT_METHOD_NOT_FOUND', 'Moyen de paiement introuvable.');
      await verifyOtp(db, env, { phone: method.phone, purpose: 'PAYMENT_METHOD', code: req.body.code });
      const updated = (
        await db.query('UPDATE payment_methods SET verified_at = now(), updated_at = now() WHERE id = $1 RETURNING *', [
          method.id,
        ])
      ).rows[0] as any;
      send(res, { paymentMethod: serializePaymentMethod(updated) });
    }),
  );

  router.patch(
    '/me/payment-methods/:methodId',
    limiters.otpSend,
    validate({
      params: z.object({ methodId: z.string().uuid() }),
      body: z.object({
        isDefault: z.boolean().optional(),
        operator: operatorSchema.optional(),
        phone: z.string().min(6).max(25).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const result = await db.tx(async (tx) => {
        const method = (
          await tx.query('SELECT * FROM payment_methods WHERE id = $1 AND user_id = $2', [req.params.methodId, auth.id])
        ).rows[0] as any;
        if (!method) throw notFound('PAYMENT_METHOD_NOT_FOUND', 'Moyen de paiement introuvable.');

        const newPhone = req.body.phone ? normalizePhone(req.body.phone, 'CG') : method.phone;
        const newOperator = req.body.operator ?? method.provider;
        const numberChanged = newPhone !== method.phone || newOperator !== method.provider;
        if (numberChanged) {
          if (req.body.phone) {
            const duplicate = await tx.query(
              'SELECT id FROM payment_methods WHERE user_id = $1 AND provider = $2 AND phone = $3 AND id <> $4',
              [auth.id, newOperator, newPhone, method.id],
            );
            if (duplicate.rows.length > 0) throw conflict('PAYMENT_METHOD_EXISTS', 'Ce numéro est déjà enregistré.');
          }
        }
        if (req.body.isDefault) {
          await tx.query('UPDATE payment_methods SET is_default = false WHERE user_id = $1', [auth.id]);
        }
        const updated = (
          await tx.query(
            `UPDATE payment_methods SET
               provider = $2, phone = $3,
               is_default = COALESCE($4, is_default),
               verified_at = CASE WHEN $5::boolean THEN NULL ELSE verified_at END,
               updated_at = now()
             WHERE id = $1 RETURNING *`,
            [method.id, newOperator, newPhone, req.body.isDefault ?? null, numberChanged],
          )
        ).rows[0] as any;
        let devCode: string | undefined;
        if (numberChanged) {
          // Changing the number clears its verification: a new OTP is required.
          const otp = await issueOtp(tx, env, { phone: newPhone, purpose: 'PAYMENT_METHOD' });
          if (env.otpDevReturnCode && !env.isProduction) devCode = otp.code;
        }
        return { updated, devCode, numberChanged };
      });
      send(res, {
        paymentMethod: serializePaymentMethod(result.updated),
        verificationRequired: result.numberChanged,
        ...(result.devCode ? { devCode: result.devCode } : {}),
      });
    }),
  );

  router.delete(
    '/me/payment-methods/:methodId',
    validate({ params: z.object({ methodId: z.string().uuid() }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      await db.tx(async (tx) => {
        const method = (
          await tx.query('SELECT * FROM payment_methods WHERE id = $1 AND user_id = $2', [req.params.methodId, auth.id])
        ).rows[0] as any;
        if (!method) throw notFound('PAYMENT_METHOD_NOT_FOUND', 'Moyen de paiement introuvable.');
        const inUse = await tx.query(
          `SELECT id FROM payouts WHERE payment_method_id = $1 AND status IN ('CREATED','INITIATED','PENDING') LIMIT 1`,
          [method.id],
        );
        if (inUse.rows.length > 0) {
          throw conflict('PAYMENT_METHOD_IN_USE', 'Ce numéro est utilisé par un versement en cours.');
        }
        await tx.query('DELETE FROM payment_methods WHERE id = $1', [method.id]);
        if (method.is_default) {
          await tx.query(
            `UPDATE payment_methods SET is_default = true
             WHERE id = (SELECT id FROM payment_methods WHERE user_id = $1 ORDER BY created_at ASC LIMIT 1)`,
            [auth.id],
          );
        }
      });
      send(res, { ok: true });
    }),
  );

  return router;
}

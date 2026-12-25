import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Env } from '../../config/env';
import type { Queryable } from '../../database/driver';
import { query, queryOne } from '../../database/sql';
import { AppError, badRequest, tooManyRequests } from '../../shared/errors';
import { createSmsProvider } from '../../integrations/sms-provider';
import { newId, randomNumericCode } from '../../shared/ids';
import { logger } from '../../shared/logger';

export type OtpPurpose = 'AUTH' | 'PHONE_CHANGE' | 'PAYMENT_METHOD';

function hashCode(env: Env, phone: string, purpose: OtpPurpose, code: string): string {
  return createHmac('sha256', env.otpSecret).update(`${purpose}:${phone}:${code}`).digest('hex');
}

/**
 * Create a 6-digit OTP for a phone number. Previous unconsumed codes for the
 * same phone and purpose are invalidated.
 */
export async function issueOtp(
  db: Queryable,
  env: Env,
  input: { phone: string; purpose: OtpPurpose },
): Promise<{ code: string; expiresInSeconds: number }> {
  const code = randomNumericCode(6);
  const expiresAt = new Date(Date.now() + env.otpTtlSeconds * 1000);
  await db.query(
    `UPDATE otp_codes SET consumed_at = now()
     WHERE phone = $1 AND purpose = $2 AND consumed_at IS NULL`,
    [input.phone, input.purpose],
  );
  await db.query(
    `INSERT INTO otp_codes (id, phone, purpose, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [newId(), input.phone, input.purpose, hashCode(env, input.phone, input.purpose, code), expiresAt.toISOString()],
  );
  // SMS delivery: console simulation for now (real SMS gateway contract pending).
  logger.info('otp_issued', { phone: input.phone, purpose: input.purpose, provider: env.smsProvider });
  const smsProvider = createSmsProvider(env);
  await smsProvider.sendOtp({
    phone: input.phone,
    code,
    purpose: input.purpose,
    expiresInSeconds: env.otpTtlSeconds,
  });
  if (!env.isProduction && env.otpDevReturnCode) {
    logger.info('otp_dev_code', { phone: input.phone, purpose: input.purpose, code });
  }
  return { code, expiresInSeconds: env.otpTtlSeconds };
}

/** Verify and consume an OTP. Throws AppError on failure. */
export async function verifyOtp(
  db: Queryable,
  env: Env,
  input: { phone: string; purpose: OtpPurpose; code: string },
): Promise<void> {
  const otp = await queryOne<{
    id: string;
    code_hash: string;
    attempts: number;
    expires_at: Date;
  }>(
    db,
    `SELECT id, code_hash, attempts, expires_at FROM otp_codes
     WHERE phone = $1 AND purpose = $2 AND consumed_at IS NULL
     ORDER BY created_at DESC LIMIT 1`,
    [input.phone, input.purpose],
  );
  if (!otp) {
    throw badRequest('OTP_NOT_FOUND', "Aucun code actif. Demande un nouveau code.");
  }
  if (new Date(otp.expires_at).getTime() < Date.now()) {
    throw badRequest('OTP_EXPIRED', 'Ce code a expiré. Demande un nouveau code.');
  }
  if (otp.attempts >= env.otpMaxAttempts) {
    throw tooManyRequests('OTP_TOO_MANY_ATTEMPTS', 'Trop de tentatives. Demande un nouveau code.');
  }
  const expected = Buffer.from(otp.code_hash, 'hex');
  const given = Buffer.from(hashCode(env, input.phone, input.purpose, input.code), 'hex');
  const ok = expected.length === given.length && timingSafeEqual(expected, given);
  if (!ok) {
    await db.query('UPDATE otp_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id]);
    throw new AppError(400, 'INVALID_OTP', 'Code de vérification incorrect.');
  }
  await db.query('UPDATE otp_codes SET consumed_at = now() WHERE id = $1', [otp.id]);
}

export async function countRecentOtps(db: Queryable, phone: string, windowSeconds: number): Promise<number> {
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const row = await queryOne<{ c: number }>(
    db,
    'SELECT count(*)::int AS c FROM otp_codes WHERE phone = $1 AND created_at >= $2',
    [phone, since],
  );
  return row?.c ?? 0;
}

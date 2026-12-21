import { z } from 'zod';

const boolFromString = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'boolean') return v;
  return ['true', '1', 'yes', 'on'].includes(String(v).trim().toLowerCase());
}, z.boolean());

const intFromString = (def: number) =>
  z.preprocess((v) => {
    if (v === undefined || v === null || v === '') return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? n : v;
  }, z.number().int().default(def));

const rawEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: intFromString(3000),

  DATABASE_URL: z.string().optional(),
  PGLITE_DATA_DIR: z.string().optional(),
  DB_DRIVER: z.enum(['pg', 'pglite']).optional(),

  JWT_ACCESS_SECRET: z.string().min(1).optional(),
  JWT_REFRESH_SECRET: z.string().min(1).optional(),
  ACCESS_TOKEN_TTL_SECONDS: intFromString(900),
  REFRESH_TOKEN_TTL_DAYS: intFromString(30),

  OTP_SECRET: z.string().min(1).optional(),
  OTP_TTL_SECONDS: intFromString(300),
  OTP_MAX_ATTEMPTS: intFromString(5),
  OTP_DEV_RETURN_CODE: boolFromString.default(true),
  SMS_PROVIDER: z.string().default('console'),

  PAYMENT_MODE: z.enum(['sandbox', 'live']).default('sandbox'),
  PAYMENT_PROVIDER: z.string().default('sandbox'),

  SUPABASE_URL: z.string().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SECRET_KEY: z.string().optional(),
  SUPABASE_JWKS_URL: z.string().optional(),
  PAYMENT_SANDBOX_WEBHOOK_SECRET: z.string().default('sandbox-webhook-secret-dev'),
  PROVIDER_FEE_FLAT: intFromString(0),
  PROVIDER_FEE_BPS: intFromString(0),
  COMMISSION_ENABLED: boolFromString.default(false),
  COMMISSION_RATE_BPS: intFromString(0),

  PUSH_NOTIFICATION_ENABLED: boolFromString.default(false),

  APP_BASE_URL: z.string().default('http://localhost:8081'),
  API_BASE_URL: z.string().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default('*'),
});

export type Env = {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  databaseUrl: string | undefined;
  pgliteDataDir: string | undefined;
  dbDriver: 'pg' | 'pglite';
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  otpSecret: string;
  otpTtlSeconds: number;
  otpMaxAttempts: number;
  otpDevReturnCode: boolean;
  smsProvider: string;
  paymentMode: 'sandbox' | 'live';
  paymentProvider: string;
  supabaseUrl: string | undefined;
  supabasePublishableKey: string | undefined;
  supabaseSecretKey: string | undefined;
  supabaseJwksUrl: string | undefined;
  sandboxWebhookSecret: string;
  providerFeeFlat: number;
  providerFeeBps: number;
  commissionEnabled: boolean;
  commissionRateBps: number;
  pushNotificationEnabled: boolean;
  appBaseUrl: string;
  apiBaseUrl: string;
  corsOrigins: string[];
};

const DEV_DEFAULTS = {
  JWT_ACCESS_SECRET: 'dev-access-secret-change-me-0123456789abcdef',
  JWT_REFRESH_SECRET: 'dev-refresh-secret-change-me-0123456789abcdef',
  OTP_SECRET: 'dev-otp-secret-change-me-0123456789abcdef',
};

export function loadEnv(source: Record<string, string | undefined> = process.env): Env {
  const parsed = rawEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  const raw = parsed.data;
  const isProduction = raw.NODE_ENV === 'production';

  const databaseUrl = raw.DATABASE_URL?.trim() || undefined;
  const dbDriver: 'pg' | 'pglite' =
    raw.DB_DRIVER ?? (databaseUrl ? 'pg' : isProduction ? 'pg' : 'pglite');

  const env: Env = {
    nodeEnv: raw.NODE_ENV,
    isProduction,
    port: raw.PORT,
    databaseUrl,
    pgliteDataDir: raw.PGLITE_DATA_DIR?.trim() || undefined,
    dbDriver,
    jwtAccessSecret: raw.JWT_ACCESS_SECRET || (isProduction ? '' : DEV_DEFAULTS.JWT_ACCESS_SECRET),
    jwtRefreshSecret: raw.JWT_REFRESH_SECRET || (isProduction ? '' : DEV_DEFAULTS.JWT_REFRESH_SECRET),
    accessTokenTtlSeconds: raw.ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTtlDays: raw.REFRESH_TOKEN_TTL_DAYS,
    otpSecret: raw.OTP_SECRET || (isProduction ? '' : DEV_DEFAULTS.OTP_SECRET),
    otpTtlSeconds: raw.OTP_TTL_SECONDS,
    otpMaxAttempts: raw.OTP_MAX_ATTEMPTS,
    otpDevReturnCode: raw.OTP_DEV_RETURN_CODE,
    smsProvider: raw.SMS_PROVIDER,
    paymentMode: raw.PAYMENT_MODE,
    paymentProvider: raw.PAYMENT_PROVIDER,
    supabaseUrl: raw.SUPABASE_URL?.trim() || undefined,
    supabasePublishableKey: raw.SUPABASE_PUBLISHABLE_KEY?.trim() || undefined,
    supabaseSecretKey: raw.SUPABASE_SECRET_KEY?.trim() || undefined,
    supabaseJwksUrl: raw.SUPABASE_JWKS_URL?.trim() || undefined,
    sandboxWebhookSecret: raw.PAYMENT_SANDBOX_WEBHOOK_SECRET,
    providerFeeFlat: raw.PROVIDER_FEE_FLAT,
    providerFeeBps: raw.PROVIDER_FEE_BPS,
    commissionEnabled: raw.COMMISSION_ENABLED,
    commissionRateBps: raw.COMMISSION_RATE_BPS,
    pushNotificationEnabled: raw.PUSH_NOTIFICATION_ENABLED,
    appBaseUrl: raw.APP_BASE_URL,
    apiBaseUrl: raw.API_BASE_URL,
    corsOrigins: raw.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  };

  validateEnv(env);
  return env;
}

function validateEnv(env: Env): void {
  const problems: string[] = [];
  if (env.isProduction) {
    if (!env.databaseUrl) problems.push('DATABASE_URL is required in production');
    if (env.jwtAccessSecret.length < 32) problems.push('JWT_ACCESS_SECRET must be at least 32 characters');
    if (env.jwtRefreshSecret.length < 32) problems.push('JWT_REFRESH_SECRET must be at least 32 characters');
    if (env.otpSecret.length < 32) problems.push('OTP_SECRET must be at least 32 characters');
    if (env.jwtAccessSecret === DEV_DEFAULTS.JWT_ACCESS_SECRET) problems.push('JWT_ACCESS_SECRET uses the development default');
    if (env.jwtRefreshSecret === DEV_DEFAULTS.JWT_REFRESH_SECRET) problems.push('JWT_REFRESH_SECRET uses the development default');
    if (env.otpSecret === DEV_DEFAULTS.OTP_SECRET) problems.push('OTP_SECRET uses the development default');
    if (env.otpDevReturnCode) problems.push('OTP_DEV_RETURN_CODE must be false in production');
    if (env.paymentMode === 'sandbox' && env.paymentProvider === 'sandbox') {
      problems.push('PAYMENT_MODE=sandbox is refused in production; configure a real provider contract');
    }
    if (env.commissionEnabled && env.commissionRateBps <= 0) {
      problems.push('COMMISSION_RATE_BPS must be positive when COMMISSION_ENABLED=true');
    }
  }
  if (env.commissionRateBps < 0 || env.commissionRateBps > 10000) {
    problems.push('COMMISSION_RATE_BPS must be between 0 and 10000');
  }
  if (env.commissionEnabled && env.commissionRateBps === 0) {
    problems.push('COMMISSION_RATE_BPS must be positive when COMMISSION_ENABLED=true');
  }
  if (env.providerFeeFlat < 0 || env.providerFeeBps < 0) {
    problems.push('PROVIDER_FEE_FLAT and PROVIDER_FEE_BPS must be positive');
  }
  if (problems.length > 0) {
    throw new Error(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }
}

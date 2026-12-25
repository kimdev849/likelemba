import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import type { Env } from '../config/env';
import { tooManyRequests } from '../shared/errors';

const handler = (_req: Request, _res: unknown, next: (err?: unknown) => void) => {
  next(tooManyRequests('RATE_LIMITED', 'Trop de tentatives. Réessaie dans quelques minutes.'));
};

export function createRateLimiters(env: Env) {
  const skip = () => env.nodeEnv === 'test';
  return {
    api: rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: 'draft-8', legacyHeaders: false, handler, skip }),
    otpSend: rateLimit({ windowMs: 10 * 60_000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, handler, skip }),
    otpVerify: rateLimit({ windowMs: 10 * 60_000, limit: 40, standardHeaders: 'draft-8', legacyHeaders: false, handler, skip }),
    login: rateLimit({ windowMs: 10 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, handler, skip }),
    payments: rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, handler, skip }),
  };
}

export type RateLimiters = ReturnType<typeof createRateLimiters>;

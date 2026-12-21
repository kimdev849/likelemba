import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { logger } from '../shared/logger';

export function requestContext(req: Request, res: Response, next: NextFunction) {
  const requestId = (req.header('x-request-id') || randomUUID()).slice(0, 80);
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  const startedAt = Date.now();
  res.on('finish', () => {
    // Do not log request bodies (may contain OTP codes or personal data).
    logger.info('http', {
      requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });
  next();
}

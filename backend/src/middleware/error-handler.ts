import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors';
import { logger } from '../shared/logger';

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Route introuvable.' } });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  // Body parser errors (invalid JSON, payload too large)
  const anyErr = err as { type?: string; status?: number; code?: string };
  if (anyErr?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Corps de requête JSON invalide.' } });
    return;
  }
  if (anyErr?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: 'Requête trop volumineuse.' } });
    return;
  }

  // PostgreSQL integrity errors
  if (anyErr?.code === '23505') {
    res.status(409).json({ error: { code: 'CONFLICT', message: 'Cette opération existe déjà.' } });
    return;
  }
  if (anyErr?.code === '23503') {
    res.status(409).json({ error: { code: 'REFERENCE_ERROR', message: 'Référence liée introuvable.' } });
    return;
  }

  logger.error('Unhandled error', {
    requestId: req.requestId,
    method: req.method,
    path: req.path,
    error: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  });
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue. Réessaie plus tard.' },
  });
}

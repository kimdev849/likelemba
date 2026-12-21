import type { NextFunction, Response } from 'express';

/** Wrap an async route handler so errors reach the error middleware. */
export function asyncHandler<Req = any>(
  fn: (req: Req, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: any, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/** Successful response envelope: { data, meta? } */
export function send(res: Response, data: unknown, status = 200, meta?: Record<string, unknown>) {
  res.status(status).json(meta ? { data, meta } : { data });
}

export type PageParams = { page: number; limit: number; offset: number };

export function parsePagination(queryParams: Record<string, unknown>): PageParams {
  const pageRaw = Number(queryParams.page ?? 1);
  const limitRaw = Number(queryParams.limit ?? 20);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 ? Math.min(Math.floor(limitRaw), 100) : 20;
  return { page, limit, offset: (page - 1) * limit };
}

export function pageMeta(p: PageParams, total: number) {
  return { page: p.page, limit: p.limit, total, totalPages: Math.max(1, Math.ceil(total / p.limit)) };
}

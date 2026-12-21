import type { Queryable, QueryResult } from './driver';

/** Typed query helper. */
export function query<T = Record<string, unknown>>(
  q: Queryable,
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  return q.query<T>(text, params);
}

/** Return the first row or undefined. */
export async function queryOne<T = Record<string, unknown>>(
  q: Queryable,
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const res = await q.query<T>(text, params);
  return res.rows[0];
}

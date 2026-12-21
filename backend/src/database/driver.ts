export type QueryResult<T = Record<string, unknown>> = {
  rows: T[];
  rowCount: number;
};

export interface Queryable {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface Db extends Queryable {
  /** Run `fn` inside a SQL transaction. All queries must use the provided `tx` object. */
  tx<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  /** Execute a multi-statement SQL script (migrations). */
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/** Convert BigInt values to Number so responses can be JSON-serialized. */
export function normalizeRow<T = Record<string, unknown>>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(row)) {
    const value = row[key];
    out[key] = typeof value === 'bigint' ? Number(value) : value;
  }
  return out as T;
}

export function normalizeRows<T = Record<string, unknown>>(rows?: Record<string, unknown>[] | null): T[] {
  if (!rows) return [];
  return rows.map((row) => normalizeRow<T>(row));
}

import pg from 'pg';
import type { Db, Queryable, QueryResult } from './driver';
import { normalizeRows } from './driver';

// Return int8 (bigint) and numeric as JS numbers (amounts are small integers in FCFA).
pg.types.setTypeParser(20, (value) => Number(value));

export async function createPgDb(connectionString: string): Promise<Db> {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    ssl: connectionString.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
  });

  const wrap = (client: pg.Pool | pg.PoolClient): Queryable => ({
    async query<T>(text: string, params?: unknown[]): Promise<QueryResult<T>> {
      const res = await client.query(text, params as unknown[] | undefined);
      return { rows: normalizeRows<T>(res.rows as Record<string, unknown>[]), rowCount: res.rowCount ?? 0 };
    },
  });

  return {
    query: (text, params) => wrap(pool).query(text, params),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(wrap(client));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    },
    async exec(sql) {
      await pool.query(sql);
    },
    async close() {
      await pool.end();
    },
  };
}

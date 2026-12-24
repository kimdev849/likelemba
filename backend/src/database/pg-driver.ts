import pg from 'pg';
import type { Db, Queryable, QueryResult } from './driver';
import { normalizeRows } from './driver';
import { logger } from '../shared/logger';

// Return int8 (bigint) and numeric as JS numbers (amounts are small integers in FCFA).
pg.types.setTypeParser(20, (value) => Number(value));

export async function createPgDb(connectionString: string): Promise<Db> {
  // Supabase (and most managed Postgres) use a certificate chain that Node's
  // default verification rejects. When the connection string asks for SSL
  // (sslmode=require/verify-*), disable strict verification and strip sslmode
  // from the URL so pg does not re-enable full verification (pg v8 treats
  // sslmode=require as verify-full).
  const needsSsl = /sslmode=/i.test(connectionString);
  let cleanUrl = connectionString;
  try {
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    cleanUrl = parsed.toString();
  } catch {
    // Fallback for non-standard connection strings: strip sslmode param manually.
    cleanUrl = connectionString
      .replace(/([?&])sslmode=[^&]*/gi, (m, sep) => (sep === '?' ? '?' : ''))
      .replace(/\?&/, '?')
      .replace(/[?&]$/, '');
  }
  const pool = new pg.Pool({
    connectionString: cleanUrl,
    max: 10,
    // Fail fast when the pooler is unreachable instead of hanging at startup.
    connectionTimeoutMillis: 15000,
    idleTimeoutMillis: 30000,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  });
  // An idle client error (pooler restart, network drop) must not crash the process.
  pool.on('error', (error) => {
    logger.error('pg_pool_error', { error: error.message });
  });

  const wrap = (client: pg.Pool | pg.PoolClient): Queryable => ({
    async query<T>(text: string, params?: unknown[]): Promise<QueryResult<T>> {
      // pg returns only the result of the last statement for multi-statement
      // SQL, and `rows` may be undefined for DDL statements (CREATE TABLE,
      // CREATE INDEX, ...). Guard against that so callers never crash.
      const res = await client.query(text, params as unknown[] | undefined);
      return { rows: normalizeRows<T>(res?.rows as Record<string, unknown>[]), rowCount: res?.rowCount ?? 0 };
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

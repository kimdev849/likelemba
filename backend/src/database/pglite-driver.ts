import { PGlite } from '@electric-sql/pglite';
import type { Db, Queryable, QueryResult } from './driver';
import { normalizeRows } from './driver';

/**
 * Embedded PostgreSQL (WASM) used for local development and tests when no
 * external PostgreSQL is configured. Not for production use.
 *
 * PGlite has a single connection: every operation is serialized through a
 * mutex so a transaction is never interleaved with other queries.
 */
export async function createPGliteDb(dataDir?: string): Promise<Db> {
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;

  let lock: Promise<void> = Promise.resolve();
  const withLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    const previous = lock;
    let release!: () => void;
    lock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  // Multi-statement SQL (migrations, DDL) cannot use the extended protocol.
  const isMultiStatement = (text: string) => text.replace(/;\s*$/, '').includes(';');

  const run = async <T>(text: string, params?: unknown[]): Promise<QueryResult<T>> => {
    if ((!params || params.length === 0) && isMultiStatement(text)) {
      await pg.exec(text);
      return { rows: [], rowCount: 0 };
    }
    const res = await pg.query(text, params as unknown[] | undefined);
    return {
      rows: normalizeRows<T>(res.rows as Record<string, unknown>[]),
      rowCount: res.affectedRows ?? res.rows.length,
    };
  };

  // Queryable that talks to PGlite directly. Callers must already hold the lock.
  const rawQueryable = (): Queryable => ({
    query: <T>(text: string, params?: unknown[]) => run<T>(text, params),
  });

  return {
    query: (text, params) => withLock(() => run(text, params)),
    tx(fn) {
      return withLock(async () => {
        await pg.exec('BEGIN');
        try {
          const result = await fn(rawQueryable());
          await pg.exec('COMMIT');
          return result;
        } catch (error) {
          await pg.exec('ROLLBACK').catch(() => undefined);
          throw error;
        }
      });
    },
    async exec(sql) {
      await withLock(async () => {
        await pg.exec(sql);
      });
    },
    async close() {
      await withLock(async () => {
        await pg.close();
      });
    },
  };
}

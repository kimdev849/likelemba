import type { Env } from '../config/env';
import type { Db } from './driver';
import { createPgDb } from './pg-driver';
import { createPGliteDb } from './pglite-driver';

export async function createDb(env: Env): Promise<Db> {
  if (env.dbDriver === 'pg') {
    if (!env.databaseUrl) {
      throw new Error('DATABASE_URL is required when DB_DRIVER=pg');
    }
    return createPgDb(env.databaseUrl);
  }
  if (env.isProduction) {
    throw new Error('PGlite is not allowed in production; set DATABASE_URL');
  }
  return createPGliteDb(env.pgliteDataDir);
}

export type { Db, Queryable } from './driver';

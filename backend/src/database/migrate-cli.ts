import 'dotenv/config';
import { loadEnv } from '../config/env';
import { createDb } from './index';
import { runMigrations } from './migrate';

async function main() {
  const env = loadEnv();
  const db = await createDb(env);
  try {
    const applied = await runMigrations(db);
    if (applied.length === 0) {
      console.log('Database is up to date. No migration applied.');
    } else {
      console.log(`Applied migrations: ${applied.join(', ')}`);
    }
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});

import 'dotenv/config';
import { createApp } from './app';
import { loadEnv } from './config/env';
import { createDb } from './database';
import { runMigrations } from './database/migrate';
import { createPaymentProvider } from './integrations/payment-provider';
import { startScheduler } from './jobs/scheduler';
import { logger } from './shared/logger';

async function main() {
  const env = loadEnv();
  const db = await createDb(env);
  const applied = await runMigrations(db);
  if (applied.length > 0) logger.info('migrations_applied', { applied });

  const paymentProvider = createPaymentProvider(env);
  const app = createApp({ db, env, paymentProvider });

  const stopScheduler = startScheduler(db, env);
  const host = env.isProduction ? '0.0.0.0' : '127.0.0.1';
  const server = app.listen(env.port, host, () => {
    logger.info('server_started', {
      host,
      port: env.port,
      nodeEnv: env.nodeEnv,
      dbDriver: env.dbDriver,
      paymentProvider: `${paymentProvider.name} (${env.paymentMode})`,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info('server_stopping', { signal });
    stopScheduler();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  logger.error('server_start_failed', { error: error instanceof Error ? error.message : String(error) });
  process.exit(1);
});

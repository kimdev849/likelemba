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
  const host = process.env.HOST?.trim() || '0.0.0.0';
  const server = app.listen(env.port, host, () => {
    logger.info('server_started', {
      host,
      port: env.port,
      nodeEnv: env.nodeEnv,
      dbDriver: env.dbDriver,
      smsProvider: env.smsProvider,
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

function isDatabaseConnectionError(message: string): boolean {
  return /ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EHOSTUNREACH|EAI_AGAIN|timeout|terminated|password authentication|self-signed certificate|database .* does not exist|too many clients/i.test(
    message,
  );
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  logger.error('server_start_failed', { error: message });
  // Show the Supabase hint only for real connection errors, not for config errors.
  if (
    isDatabaseConnectionError(message) &&
    /supabase\.co|pooler\.supabase\.com/i.test(process.env.DATABASE_URL ?? '')
  ) {
    console.error('\n[LIKELEMBA+] Connexion Supabase échouée.');
    console.error('  - Vérifiez DATABASE_URL (pooler Supavisor, port 5432 session ou 6543 transaction, utilisateur postgres.<ref>).');
    console.error('  - Render n\'a pas d\'IPv6 sortant : la connexion directe (db.<ref>.supabase.co) échoue. Utilisez le pooler.');
    console.error('  - Activez le pooler : tableau de bord Supabase → bouton "Connect" (en haut) → "Session pooler" / "Transaction pooler" → copier la chaîne.');
    console.error('  - URL directe : https://supabase.com/dashboard/project/kpgvqfparmfdeewbdyai\n');
  }
  process.exit(1);
});

/**
 * Grant or revoke the ADMIN role for an existing account.
 *
 * Usage:
 *   npm run grant-admin -- +242061234567
 *   npm run grant-admin -- +242061234567 --revoke
 *
 * The account must already exist (sign in once in the mobile app first).
 * The operation is written to audit_logs.
 */
import 'dotenv/config';
import { loadEnv } from '../config/env';
import { createDb } from '../database';
import { runMigrations } from '../database/migrate';
import { queryOne } from '../database/sql';
import { writeAudit } from '../shared/events';
import { normalizePhone } from '../shared/phone';

async function main() {
  const args = process.argv.slice(2);
  const revoke = args.includes('--revoke');
  const rawPhone = args.find((a) => !a.startsWith('--'));
  if (!rawPhone) {
    console.error('Usage: npm run grant-admin -- <téléphone> [--revoke]');
    process.exit(1);
  }
  const phone = normalizePhone(rawPhone, 'CG');
  const env = loadEnv();
  const db = await createDb(env);
  try {
    await runMigrations(db);
    const user = await queryOne<{ id: string; role: string; status: string; first_name: string | null }>(
      db,
      'SELECT id, role, status, first_name FROM users WHERE phone = $1',
      [phone],
    );
    if (!user) {
      console.error(`Aucun compte trouvé pour ${phone}. Connecte-toi d’abord dans l’application mobile.`);
      process.exitCode = 1;
      return;
    }
    if (user.status === 'DELETED') {
      console.error('Ce compte est supprimé.');
      process.exitCode = 1;
      return;
    }
    const newRole = revoke ? 'MEMBER' : 'ADMIN';
    if (revoke && user.role === 'ADMIN') {
      const others = await queryOne<{ c: number }>(
        db,
        `SELECT count(*)::int AS c FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' AND id <> $1`,
        [user.id],
      );
      if ((others?.c ?? 0) === 0) {
        console.error('Refusé : c’est le dernier administrateur actif.');
        process.exitCode = 1;
        return;
      }
    }
    await db.query('UPDATE users SET role = $2, updated_at = now() WHERE id = $1', [user.id, newRole]);
    await writeAudit(db, {
      actorId: null,
      action: revoke ? 'ADMIN_ROLE_REVOKED' : 'ADMIN_ROLE_GRANTED',
      entityType: 'user',
      entityId: user.id,
      oldValue: { role: user.role },
      newValue: { role: newRole },
      reason: 'CLI grant-admin',
    });
    console.log(`${phone} est maintenant ${newRole === 'ADMIN' ? 'administrateur' : 'membre'}.`);
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('Erreur :', error instanceof Error ? error.message : error);
  process.exit(1);
});

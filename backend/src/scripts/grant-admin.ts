/**
 * Grant or revoke the ADMIN role for an existing account.
 *
 * Usage:
 *   npm run grant-admin -- +242061234567
 *   npm run grant-admin -- +242061234567 --email=admin@exemple.com
 *   npm run grant-admin -- admin@exemple.com
 *   npm run grant-admin -- +242061234567 --revoke
 *
 * The account must already exist (sign in once in the mobile app first).
 * The phone number or the e-mail address identifies the account.
 * --email=<adresse> sets (or replaces) the e-mail used to sign in to the back-office.
 * The operation is written to audit_logs.
 */
import 'dotenv/config';
import { loadEnv } from '../config/env';
import { createDb } from '../database';
import { runMigrations } from '../database/migrate';
import { queryOne } from '../database/sql';
import { writeAudit } from '../shared/events';
import { normalizePhone } from '../shared/phone';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function main() {
  const args = process.argv.slice(2);
  const revoke = args.includes('--revoke');
  const emailArg = args.find((a) => a.startsWith('--email='));
  const emailToSet = emailArg ? emailArg.slice('--email='.length).trim().toLowerCase() : undefined;
  const raw = args.find((a) => !a.startsWith('--'));
  if (!raw) {
    console.error('Usage: npm run grant-admin -- <téléphone ou e-mail> [--email=adresse] [--revoke]');
    process.exit(1);
  }
  if (emailToSet !== undefined && !EMAIL_PATTERN.test(emailToSet)) {
    console.error('Adresse e-mail invalide.');
    process.exit(1);
  }
  const isEmail = raw.includes('@');
  const phone = isEmail ? null : normalizePhone(raw, 'CG');
  const email = isEmail ? raw.trim().toLowerCase() : emailToSet;
  const env = loadEnv();
  const db = await createDb(env);
  try {
    await runMigrations(db);
    const user = await queryOne<{ id: string; role: string; status: string; first_name: string | null; email: string | null }>(
      db,
      isEmail
        ? 'SELECT id, role, status, first_name, email FROM users WHERE lower(email) = $1'
        : 'SELECT id, role, status, first_name, email FROM users WHERE phone = $1',
      [isEmail ? email : phone],
    );
    if (!user) {
      console.error(`Aucun compte trouvé pour ${raw}. Connecte-toi d’abord dans l’application mobile.`);
      process.exitCode = 1;
      return;
    }
    if (user.status === 'DELETED') {
      console.error('Ce compte est supprimé.');
      process.exitCode = 1;
      return;
    }
    if (email !== undefined && email !== null && email !== user.email) {
      const taken = await queryOne<{ id: string }>(
        db,
        'SELECT id FROM users WHERE lower(email) = $1 AND id <> $2',
        [email, user.id],
      );
      if (taken) {
        console.error(`L’adresse ${email} est déjà utilisée par un autre compte.`);
        process.exitCode = 1;
        return;
      }
    }
    const newRole = revoke ? 'MEMBER' : 'ADMIN';
    const newEmail = email ?? user.email;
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
    await db.query('UPDATE users SET role = $2, email = $3, updated_at = now() WHERE id = $1', [
      user.id,
      newRole,
      newEmail,
    ]);
    await writeAudit(db, {
      actorId: null,
      action: revoke ? 'ADMIN_ROLE_REVOKED' : 'ADMIN_ROLE_GRANTED',
      entityType: 'user',
      entityId: user.id,
      oldValue: { role: user.role, email: user.email },
      newValue: { role: newRole, email: newEmail },
      reason: 'CLI grant-admin',
    });
    console.log(
      `${phone ?? user.email} est maintenant ${newRole === 'ADMIN' ? 'administrateur' : 'membre'}${newEmail ? ` (e-mail : ${newEmail})` : ''}.`,
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error('Erreur :', error instanceof Error ? error.message : error);
  process.exit(1);
});

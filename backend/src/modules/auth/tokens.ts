import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Env } from '../../config/env';
import type { Db, Queryable } from '../../database/driver';
import { queryOne } from '../../database/sql';
import { unauthorized } from '../../shared/errors';
import { newId } from '../../shared/ids';
import type { AccessTokenPayload, UserRole } from '../../middleware/auth';

export type TokenPair = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
  sessionId: string;
};

export type RefreshPayload = {
  sub: string;
  sid: string;
  typ: 'refresh';
  jti: string;
};

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** Internal signal: an already rotated refresh token was replayed. */
class RefreshReuseError extends Error {
  constructor(readonly sessionId: string) {
    super('REFRESH_TOKEN_REUSED');
  }
}

export async function createSessionTokens(
  q: Queryable,
  env: Env,
  user: { id: string; role: UserRole },
  context: { deviceInfo?: string | null; ip?: string | null } = {},
): Promise<TokenPair> {
  const sessionId = newId();
  const refreshJti = randomBytes(16).toString('hex');
  const accessToken = jwt.sign({ sub: user.id, role: user.role, typ: 'access' } satisfies AccessTokenPayload, env.jwtAccessSecret, {
    algorithm: 'HS256',
    expiresIn: env.accessTokenTtlSeconds,
  });
  const refreshToken = jwt.sign(
    { sub: user.id, sid: sessionId, typ: 'refresh', jti: refreshJti } satisfies RefreshPayload,
    env.jwtRefreshSecret,
    { algorithm: 'HS256', expiresIn: `${env.refreshTokenTtlDays}d` },
  );
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 3600 * 1000);
  await q.query(
    `INSERT INTO sessions (id, user_id, refresh_token_hash, device_info, ip, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [sessionId, user.id, sha256(refreshToken), context.deviceInfo ?? null, context.ip ?? null, expiresAt.toISOString()],
  );
  return {
    accessToken,
    refreshToken,
    accessTokenExpiresIn: env.accessTokenTtlSeconds,
    refreshTokenExpiresIn: env.refreshTokenTtlDays * 24 * 3600,
    sessionId,
  };
}

/**
 * Rotate a refresh token: the old session is revoked and a new one is created.
 * The rotation runs in one transaction and locks the session row, so two
 * concurrent refresh calls with the same token cannot both succeed.
 */
export async function rotateRefreshToken(
  q: Db,
  env: Env,
  refreshToken: string,
  context: { deviceInfo?: string | null; ip?: string | null } = {},
): Promise<TokenPair> {
  let payload: RefreshPayload;
  try {
    payload = jwt.verify(refreshToken, env.jwtRefreshSecret, { algorithms: ['HS256'] }) as RefreshPayload;
  } catch {
    throw unauthorized('INVALID_REFRESH_TOKEN', 'Session expirée. Reconnecte-toi.');
  }
  if (payload.typ !== 'refresh' || !payload.sid || !payload.sub) {
    throw unauthorized('INVALID_REFRESH_TOKEN', 'Jeton de session invalide.');
  }
  const tokenHash = sha256(refreshToken);
  try {
    return await q.tx(async (tx) => {
      const session = await queryOne<{
        id: string;
        user_id: string;
        refresh_token_hash: string;
        expires_at: Date;
        revoked_at: Date | null;
      }>(tx, 'SELECT id, user_id, refresh_token_hash, expires_at, revoked_at FROM sessions WHERE id = $1 FOR UPDATE', [
        payload.sid,
      ]);
      if (!session || session.revoked_at || new Date(session.expires_at).getTime() < Date.now()) {
        throw unauthorized('SESSION_REVOKED', 'Session expirée. Reconnecte-toi.');
      }
      if (session.refresh_token_hash !== tokenHash) {
        // A rotated token is replayed: revoke the session family for safety.
        throw new RefreshReuseError(session.id);
      }
      const user = await queryOne<{ id: string; role: UserRole; status: string }>(
        tx,
        'SELECT id, role, status FROM users WHERE id = $1',
        [session.user_id],
      );
      if (!user || user.status !== 'ACTIVE') {
        throw unauthorized('ACCOUNT_INACTIVE', 'Ce compte n’est pas actif.');
      }
      const revoked = await tx.query<{ id: string }>(
        'UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL RETURNING id',
        [session.id],
      );
      if (revoked.rows.length === 0) {
        throw unauthorized('SESSION_REVOKED', 'Session expirée. Reconnecte-toi.');
      }
      return createSessionTokens(tx, env, { id: user.id, role: user.role }, context);
    });
  } catch (error) {
    if (error instanceof RefreshReuseError) {
      // The transaction was rolled back: persist the revocation separately.
      await q.query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [error.sessionId]);
      throw unauthorized('REFRESH_TOKEN_REUSED', 'Session invalide. Reconnecte-toi.');
    }
    throw error;
  }
}

export async function revokeSessionByToken(q: Queryable, env: Env, refreshToken: string): Promise<void> {
  try {
    const payload = jwt.verify(refreshToken, env.jwtRefreshSecret, { algorithms: ['HS256'] }) as RefreshPayload;
    if (payload.sid) {
      await q.query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL', [payload.sid]);
    }
  } catch {
    // Logging out with an invalid token is a no-op.
  }
}

export async function revokeAllSessions(q: Queryable, userId: string): Promise<void> {
  await q.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
}

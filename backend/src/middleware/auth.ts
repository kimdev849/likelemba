import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Env } from '../config/env';
import type { Db } from '../database/driver';
import { queryOne } from '../database/sql';
import { forbidden, unauthorized } from '../shared/errors';

export type UserRole = 'MEMBER' | 'ADMIN';

export type AuthUser = {
  id: string;
  role: UserRole;
  phone: string;
  firstName: string | null;
  lastName: string | null;
};

export type AccessTokenPayload = {
  sub: string;
  role: UserRole;
  typ: 'access';
};

export function createAuthMiddleware(db: Db, env: Env) {
  return async function requireAuth(req: Request, _res: Response, next: NextFunction) {
    try {
      const header = req.header('authorization') || '';
      const [scheme, token] = header.split(' ');
      if (scheme?.toLowerCase() !== 'bearer' || !token) {
        throw unauthorized();
      }
      let payload: AccessTokenPayload;
      try {
        payload = jwt.verify(token, env.jwtAccessSecret, { algorithms: ['HS256'] }) as AccessTokenPayload;
      } catch {
        throw unauthorized('INVALID_TOKEN', 'Session expirée ou invalide.');
      }
      if (payload.typ !== 'access' || !payload.sub) {
        throw unauthorized('INVALID_TOKEN', 'Jeton invalide.');
      }
      const user = await queryOne<{
        id: string;
        role: UserRole;
        phone: string;
        first_name: string | null;
        last_name: string | null;
        status: string;
      }>(db, 'SELECT id, role, phone, first_name, last_name, status FROM users WHERE id = $1', [payload.sub]);
      if (!user) throw unauthorized('INVALID_TOKEN', 'Compte introuvable.');
      if (user.status === 'SUSPENDED') throw forbidden('ACCOUNT_SUSPENDED', 'Ce compte est suspendu.');
      if (user.status !== 'ACTIVE') throw unauthorized('ACCOUNT_INACTIVE', 'Ce compte n’est pas actif.');
      req.user = {
        id: user.id,
        role: user.role,
        phone: user.phone,
        firstName: user.first_name,
        lastName: user.last_name,
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Reserved for the future admin panel (phase 2). */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(unauthorized());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(forbidden('ROLE_FORBIDDEN', "Ton rôle ne permet pas cette action."));
      return;
    }
    next();
  };
}

export function getAuthUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

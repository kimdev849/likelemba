import type { Queryable } from '../../database/driver';
import { query, queryOne } from '../../database/sql';
import { newId } from '../../shared/ids';

export type UserRow = {
  id: string;
  phone: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  phone_verified_at: Date | null;
  avatar_url: string | null;
  role: 'MEMBER' | 'ADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  country_code: string;
  created_at: Date;
  updated_at: Date;
};

export type PublicUser = {
  id: string;
  phone: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  phoneVerified: boolean;
  avatarUrl: string | null;
  role: 'MEMBER' | 'ADMIN';
  status: 'ACTIVE' | 'SUSPENDED' | 'DELETED';
  countryCode: string;
  createdAt: Date;
  needsProfile: boolean;
};

export function serializeUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    phone: row.phone,
    email: row.email ?? null,
    firstName: row.first_name,
    lastName: row.last_name,
    phoneVerified: Boolean(row.phone_verified_at),
    avatarUrl: row.avatar_url,
    role: row.role,
    status: row.status,
    countryCode: row.country_code,
    createdAt: row.created_at,
    needsProfile: !row.first_name || !row.last_name,
  };
}

export async function findUserById(q: Queryable, id: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>(q, 'SELECT * FROM users WHERE id = $1', [id]);
}

export async function ensureNotificationPreferences(q: Queryable, userId: string): Promise<void> {
  await q.query(
    'INSERT INTO notification_preferences (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING',
    [userId],
  );
}

export function serializePaymentMethod(row: {
  id: string;
  provider: string;
  phone: string;
  is_default: boolean;
  verified_at: Date | null;
  created_at: Date;
}) {
  return {
    id: row.id,
    operator: row.provider,
    phone: row.phone,
    isDefault: row.is_default,
    verified: Boolean(row.verified_at),
    createdAt: row.created_at,
  };
}

export async function listPaymentMethods(q: Queryable, userId: string) {
  const res = await query(
    q,
    'SELECT * FROM payment_methods WHERE user_id = $1 ORDER BY is_default DESC, created_at ASC',
    [userId],
  );
  return res.rows.map((r: any) => serializePaymentMethod(r));
}

export async function createPaymentMethod(
  q: Queryable,
  userId: string,
  input: { operator: 'MTN_MOMO' | 'AIRTEL_MONEY'; phone: string },
) {
  const existing = await queryOne(q, 'SELECT * FROM payment_methods WHERE user_id = $1 AND provider = $2 AND phone = $3', [
    userId,
    input.operator,
    input.phone,
  ]);
  if (existing) return { method: existing as any, created: false };
  const count = await queryOne<{ c: number }>(q, 'SELECT count(*)::int AS c FROM payment_methods WHERE user_id = $1', [userId]);
  const isDefault = (count?.c ?? 0) === 0;
  const inserted = await queryOne(
    q,
    `INSERT INTO payment_methods (id, user_id, provider, phone, is_default)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [newId(), userId, input.operator, input.phone, isDefault],
  );
  return { method: inserted as any, created: true };
}

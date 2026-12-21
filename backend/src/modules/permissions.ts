import type { Queryable } from '../database/driver';
import { queryOne } from '../database/sql';
import { forbidden, notFound } from '../shared/errors';

export type GroupRow = {
  id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  owner_id: string;
  status: 'DRAFT' | 'PENDING' | 'READY' | 'ACTIVE' | 'SUSPENDED' | 'COMPLETED' | 'ARCHIVED';
  created_at: Date;
  updated_at: Date;
};

export type Membership = {
  id: string;
  group_id: string;
  user_id: string;
  role: 'OWNER' | 'MEMBER';
  status: 'ACTIVE' | 'LEFT' | 'REMOVED';
  joined_at: Date;
  left_at: Date | null;
};

/**
 * Centralized authorization. Every group-scoped route uses these helpers;
 * the mobile app UI checks are never trusted.
 */
export async function getGroupOr404(q: Queryable, groupId: string): Promise<GroupRow> {
  const group = await queryOne<GroupRow>(q, 'SELECT * FROM groups WHERE id = $1', [groupId]);
  if (!group) throw notFound('GROUP_NOT_FOUND', 'Groupe introuvable.');
  return group;
}

export async function getActiveMembership(
  q: Queryable,
  groupId: string,
  userId: string,
): Promise<Membership | undefined> {
  return queryOne<Membership>(
    q,
    `SELECT * FROM group_members WHERE group_id = $1 AND user_id = $2 AND status = 'ACTIVE'`,
    [groupId, userId],
  );
}

export async function requireGroupMember(q: Queryable, groupId: string, userId: string): Promise<{ group: GroupRow; membership: Membership }> {
  const group = await getGroupOr404(q, groupId);
  const membership = await getActiveMembership(q, groupId, userId);
  if (!membership) {
    throw forbidden('NOT_GROUP_MEMBER', "Tu n'es pas membre de ce groupe.");
  }
  return { group, membership };
}

export async function requireGroupOwner(q: Queryable, groupId: string, userId: string): Promise<{ group: GroupRow; membership: Membership }> {
  const result = await requireGroupMember(q, groupId, userId);
  if (result.membership.role !== 'OWNER') {
    throw forbidden('NOT_GROUP_OWNER', 'Seul le responsable du groupe peut faire cette action.');
  }
  return result;
}

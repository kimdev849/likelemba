import type { Queryable } from '../database/driver';
import { query } from '../database/sql';
import { newId } from './ids';
import type { Env } from '../config/env';
import { sendPushToUser } from '../integrations/push';

export type NotificationType =
  | 'INVITATION_RECEIVED'
  | 'INVITATION_ACCEPTED'
  | 'MEMBER_JOINED'
  | 'GROUP_READY'
  | 'CYCLE_PROPOSED'
  | 'CYCLE_STARTED'
  | 'CYCLE_COMPLETED'
  | 'NEW_CYCLE'
  | 'NEW_PERIOD'
  | 'REMINDER'
  | 'CONTRIBUTION_LATE'
  | 'PAYMENT_CONFIRMED'
  | 'PAYMENT_FAILED'
  | 'PAYMENT_PENDING'
  | 'TURN_APPROACHING'
  | 'COLLECTION_COMPLETE'
  | 'PAYOUT_PENDING'
  | 'PAYOUT_CONFIRMED'
  | 'PAYOUT_FAILED'
  | 'ANNOUNCEMENT'
  | 'COMPLAINT_UPDATED'
  | 'SECURITY_ALERT'
  | 'ANNOUNCEMENT_PLATFORM';

type PrefKey = 'reminders' | 'payments' | 'payouts' | 'invitations' | 'announcements' | 'security';

const TYPE_PREF: Record<NotificationType, PrefKey> = {
  INVITATION_RECEIVED: 'invitations',
  INVITATION_ACCEPTED: 'invitations',
  MEMBER_JOINED: 'invitations',
  GROUP_READY: 'invitations',
  CYCLE_PROPOSED: 'invitations',
  CYCLE_STARTED: 'reminders',
  CYCLE_COMPLETED: 'reminders',
  NEW_CYCLE: 'reminders',
  NEW_PERIOD: 'reminders',
  REMINDER: 'reminders',
  CONTRIBUTION_LATE: 'reminders',
  PAYMENT_CONFIRMED: 'payments',
  PAYMENT_FAILED: 'payments',
  PAYMENT_PENDING: 'payments',
  TURN_APPROACHING: 'payouts',
  COLLECTION_COMPLETE: 'payouts',
  PAYOUT_PENDING: 'payouts',
  PAYOUT_CONFIRMED: 'payouts',
  PAYOUT_FAILED: 'payouts',
  ANNOUNCEMENT: 'announcements',
  ANNOUNCEMENT_PLATFORM: 'announcements',
  COMPLAINT_UPDATED: 'security',
  SECURITY_ALERT: 'security',
};

export type NotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  /** English translation shown when the user's app language is English. */
  titleEn?: string;
  messageEn?: string;
  data?: Record<string, unknown>;
  dedupeKey?: string;
};

/**
 * Create an in-app notification (respecting user preferences) and push it.
 * `dedupeKey` guarantees one notification per business event.
 */
export async function notify(q: Queryable, env: Env, input: NotificationInput): Promise<void> {
  const prefKey = TYPE_PREF[input.type];
  const prefs = await query<Record<PrefKey, boolean>>(
    q,
    'SELECT reminders, payments, payouts, invitations, announcements, security FROM notification_preferences WHERE user_id = $1',
    [input.userId],
  );
  const pref = prefs.rows[0];
  // Security alerts and operational payment confirmations cannot be disabled.
  if (pref && pref[prefKey] === false && input.type !== 'SECURITY_ALERT' && input.type !== 'PAYMENT_CONFIRMED' && input.type !== 'PAYOUT_CONFIRMED') {
    return;
  }

  const inserted = await query<{ id: string }>(
    q,
    `INSERT INTO notifications (id, user_id, type, title, message, title_en, message_en, data, dedupe_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      newId(),
      input.userId,
      input.type,
      input.title,
      input.message,
      input.titleEn ?? null,
      input.messageEn ?? null,
      input.data ? JSON.stringify(input.data) : null,
      input.dedupeKey ?? null,
    ],
  );
  if (inserted.rows.length === 0) return; // already sent
  await sendPushToUser(q, env, input.userId, {
    title: input.title,
    body: input.message,
    data: input.data,
  });
}

export type GroupEventType =
  | 'GROUP_CREATED'
  | 'MEMBER_JOINED'
  | 'MEMBER_LEFT'
  | 'OWNER_CHANGED'
  | 'CONDITIONS_CHANGED'
  | 'HEADS_CHANGED'
  | 'TURN_ORDER_SET'
  | 'NEW_CYCLE'
  | 'CYCLE_PROPOSED'
  | 'CYCLE_VALIDATED'
  | 'CYCLE_STARTED'
  | 'PAYMENT_CONFIRMED'
  | 'TURN_COLLECTION_COMPLETE'
  | 'PAYOUT_CONFIRMED'
  | 'TURN_PAID'
  | 'CYCLE_COMPLETED'
  | 'ANNOUNCEMENT_PUBLISHED';

export async function addGroupEvent(
  q: Queryable,
  input: {
    groupId: string;
    cycleId?: string | null;
    actorId?: string | null;
    type: GroupEventType;
    message: string;
    /** English translation shown when the app language is English. */
    messageEn?: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await query(
    q,
    `INSERT INTO group_events (id, group_id, cycle_id, actor_id, type, message, message_en, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      newId(),
      input.groupId,
      input.cycleId ?? null,
      input.actorId ?? null,
      input.type,
      input.message,
      input.messageEn ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
    ],
  );
}

export async function writeAudit(
  q: Queryable,
  input: {
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    oldValue?: unknown;
    newValue?: unknown;
    reason?: string | null;
  },
): Promise<void> {
  await query(
    q,
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, old_value, new_value, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      newId(),
      input.actorId ?? null,
      input.action,
      input.entityType,
      input.entityId ?? null,
      input.oldValue !== undefined ? JSON.stringify(input.oldValue) : null,
      input.newValue !== undefined ? JSON.stringify(input.newValue) : null,
      input.reason ?? null,
    ],
  );
}

/** Format a date column (Date or ISO string) to YYYY-MM-DD. */
export function toDateString(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const str = String(value);
  return str.length >= 10 ? str.slice(0, 10) : str;
}

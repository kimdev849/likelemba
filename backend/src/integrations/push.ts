import type { Env } from '../config/env';
import type { Queryable } from '../database/driver';
import { query } from '../database/sql';
import { logger } from '../shared/logger';

export type PushMessage = {
  title: string;
  body: string;
  data?: Record<string, unknown>;
};

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/**
 * Send a push notification to all registered devices of a user.
 * Never throws: notification delivery must not break business operations.
 */
export async function sendPushToUser(q: Queryable, env: Env, userId: string, message: PushMessage): Promise<void> {
  if (!env.pushNotificationEnabled) {
    logger.info('push_disabled', { userId, title: message.title });
    return;
  }
  try {
    const devices = await query<{ expo_token: string }>(q, 'SELECT expo_token FROM push_devices WHERE user_id = $1', [userId]);
    if (devices.rows.length === 0) return;
    const payload = devices.rows.map((d) => ({
      to: d.expo_token,
      title: message.title,
      body: message.body,
      data: message.data ?? {},
      sound: 'default',
    }));
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      logger.warn('push_delivery_failed', { userId, status: response.status });
    }
  } catch (error) {
    logger.warn('push_delivery_error', { userId, error: error instanceof Error ? error.message : String(error) });
  }
}

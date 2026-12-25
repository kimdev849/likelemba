import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { notFound } from '../../shared/errors';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { paginationQuerySchema, uuidSchema } from '../../shared/schemas';

function serializeNotification(row: any) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    titleEn: row.title_en ?? null,
    message: row.message,
    messageEn: row.message_en ?? null,
    data: row.data,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

export function createNotificationsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/notifications',
    validate({
      query: paginationQuerySchema.extend({ unreadOnly: z.enum(['true', 'false']).optional() }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const paging = parsePagination(req.query as any);
      const unreadOnly = (req.query as any).unreadOnly === 'true';
      const where = unreadOnly ? 'user_id = $1 AND read_at IS NULL' : 'user_id = $1';
      const total = await db.query<{ c: number }>(`SELECT count(*)::int AS c FROM notifications WHERE ${where}`, [auth.id]);
      const rows = await db.query<any>(
        `SELECT * FROM notifications WHERE ${where} ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [auth.id, paging.limit, paging.offset],
      );
      const unread = await db.query<{ c: number }>(
        'SELECT count(*)::int AS c FROM notifications WHERE user_id = $1 AND read_at IS NULL',
        [auth.id],
      );
      send(
        res,
        { notifications: rows.rows.map(serializeNotification), unreadCount: unread.rows[0]?.c ?? 0 },
        200,
        pageMeta(paging, total.rows[0]?.c ?? 0),
      );
    }),
  );

  router.patch(
    '/notifications/:notificationId/read',
    validate({ params: z.object({ notificationId: uuidSchema }) }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const updated = await db.query(
        'UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = $1 AND user_id = $2 RETURNING id',
        [req.params.notificationId, auth.id],
      );
      if (updated.rows.length === 0) throw notFound('NOTIFICATION_NOT_FOUND', 'Notification introuvable.');
      send(res, { ok: true });
    }),
  );

  router.post(
    '/notifications/read-all',
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      await db.query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL', [auth.id]);
      send(res, { ok: true });
    }),
  );

  // --- Push device registration (Expo push token) ---
  router.post(
    '/notifications/devices',
    validate({
      body: z.object({
        expoToken: z.string().min(10).max(200),
        platform: z.enum(['ios', 'android']).optional(),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      await db.query(
        `INSERT INTO push_devices (id, user_id, expo_token, platform)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (expo_token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()`,
        [newId(), auth.id, req.body.expoToken, req.body.platform ?? null],
      );
      send(res, { ok: true }, 201);
    }),
  );

  return router;
}

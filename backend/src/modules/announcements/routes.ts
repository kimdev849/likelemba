import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDeps } from '../../context';
import { getAuthUser } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { addGroupEvent, notify } from '../../shared/events';
import { asyncHandler, pageMeta, parsePagination, send } from '../../shared/http';
import { newId } from '../../shared/ids';
import { paginationQuerySchema, uuidSchema } from '../../shared/schemas';
import { requireGroupMember, requireGroupOwner } from '../permissions';
import { findUserById } from '../users/serialize';

const groupParams = z.object({ groupId: uuidSchema });

export function createAnnouncementsRouter(deps: AppDeps, requireAuth: RequestHandler): Router {
  const { db, env } = deps;
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/groups/:groupId/announcements',
    validate({ params: groupParams, query: paginationQuerySchema }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupMember(db, req.params.groupId, auth.id);
      const paging = parsePagination(req.query as any);
      const total = await db.query<{ c: number }>('SELECT count(*)::int AS c FROM announcements WHERE group_id = $1', [group.id]);
      const rows = await db.query<any>(
        `SELECT a.*, u.first_name AS author_first_name, u.last_name AS author_last_name
         FROM announcements a LEFT JOIN users u ON u.id = a.author_id
         WHERE a.group_id = $1 ORDER BY a.created_at DESC LIMIT $2 OFFSET $3`,
        [group.id, paging.limit, paging.offset],
      );
      send(
        res,
        {
          announcements: rows.rows.map((a: any) => ({
            id: a.id,
            groupId: a.group_id,
            title: a.title,
            content: a.content,
            authorFirstName: a.author_first_name,
            authorLastName: a.author_last_name,
            createdAt: a.created_at,
          })),
        },
        200,
        pageMeta(paging, total.rows[0]?.c ?? 0),
      );
    }),
  );

  router.post(
    '/groups/:groupId/announcements',
    validate({
      params: groupParams,
      body: z.object({
        title: z.string().trim().min(2).max(100),
        content: z.string().trim().min(2).max(2000),
      }),
    }),
    asyncHandler(async (req, res) => {
      const auth = getAuthUser(req);
      const { group } = await requireGroupOwner(db, req.params.groupId, auth.id);
      const author = await findUserById(db, auth.id);
      const created = await db.tx(async (tx) => {
        const id = newId();
        const row = await tx.query(
          `INSERT INTO announcements (id, group_id, author_id, title, content) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [id, group.id, auth.id, req.body.title, req.body.content],
        );
        await addGroupEvent(tx, {
          groupId: group.id,
          actorId: auth.id,
          type: 'ANNOUNCEMENT_PUBLISHED',
          message: `Annonce publiée : ${req.body.title}`,
          messageEn: `Announcement published: ${req.body.title}`,
        });
        const members = await tx.query<{ user_id: string }>(
          `SELECT user_id FROM group_members WHERE group_id = $1 AND status = 'ACTIVE'`,
          [group.id],
        );
        for (const m of members.rows) {
          if (m.user_id === auth.id) continue;
          await notify(tx, env, {
            userId: m.user_id,
            type: 'ANNOUNCEMENT',
            title: `Annonce — ${group.name}`,
            message: `${author?.first_name ?? 'Le responsable'} : ${req.body.title}`,
            titleEn: `Announcement — ${group.name}`,
            messageEn: `${author?.first_name ?? 'The owner'}: ${req.body.title}`,
            data: { groupId: group.id, announcementId: id },
            dedupeKey: `announcement:${id}:${m.user_id}`,
          });
        }
        return row.rows[0] as any;
      });
      send(
        res,
        {
          announcement: {
            id: created.id,
            groupId: created.group_id,
            title: created.title,
            content: created.content,
            authorFirstName: author?.first_name ?? null,
            authorLastName: author?.last_name ?? null,
            createdAt: created.created_at,
          },
        },
        201,
      );
    }),
  );

  return router;
}

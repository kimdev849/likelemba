import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { AppDeps } from './context';
import { createAuthMiddleware } from './middleware/auth';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { createRateLimiters } from './middleware/rate-limit';
import { requestContext } from './middleware/request-context';
import { createAdminRouter } from './modules/admin/routes';
import { createAnnouncementsRouter } from './modules/announcements/routes';
import { createAuthRouter } from './modules/auth/routes';
import { createComplaintsRouter } from './modules/complaints/routes';
import { createContributionsRouter } from './modules/contributions/routes';
import { createCyclesRouter } from './modules/cycles/routes';
import { createGroupsRouter } from './modules/groups/routes';
import { createHeadsRouter } from './modules/heads/routes';
import { createHomeRouter } from './modules/home/routes';
import { createInvitationsRouter } from './modules/invitations/routes';
import { createNotificationsRouter } from './modules/notifications/routes';
import { createPaymentsRouter, createPaymentsWebhookRouter } from './modules/payments/routes';
import { createPayoutsRouter } from './modules/payouts/routes';
import { createTurnsRouter } from './modules/turns/routes';
import { createUsersRouter } from './modules/users/routes';
import { send } from './shared/http';

export function createApp(deps: AppDeps): Express {
  const { env } = deps;
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins.includes('*') ? true : env.corsOrigins,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-provider-signature'],
    }),
  );
  app.use(requestContext);
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = Buffer.from(buf);
      },
    }),
  );

  const requireAuth = createAuthMiddleware(deps.db, env);
  const limiters = createRateLimiters(env);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'likelemba-backend', version: '1.0.0' });
  });

  app.use('/api/v1', limiters.api);

  // Contract initial routes (all under /api/v1)
  app.use('/api/v1', createPaymentsWebhookRouter(deps));
  app.use('/api/v1/auth', createAuthRouter(deps, requireAuth, limiters));
  app.use('/api/v1/users', createUsersRouter(deps, requireAuth, limiters));
  app.use('/api/v1/groups', createGroupsRouter(deps, requireAuth));
  app.use('/api/v1', createInvitationsRouter(deps, requireAuth));
  app.use('/api/v1', createHeadsRouter(deps, requireAuth));
  app.use('/api/v1', createCyclesRouter(deps, requireAuth));
  app.use('/api/v1', createTurnsRouter(deps, requireAuth));
  app.use('/api/v1', createContributionsRouter(deps, requireAuth, limiters));
  app.use('/api/v1', createPaymentsRouter(deps, requireAuth, limiters));
  app.use('/api/v1', createPayoutsRouter(deps, requireAuth));
  app.use('/api/v1', createNotificationsRouter(deps, requireAuth));
  app.use('/api/v1', createAnnouncementsRouter(deps, requireAuth));
  app.use('/api/v1', createComplaintsRouter(deps, requireAuth));
  app.use('/api/v1', createHomeRouter(deps, requireAuth));
  app.use('/api/v1/admin', createAdminRouter(deps, requireAuth));

  app.get('/api/v1', (_req, res) => {
    send(res, { name: 'LIKELEMBA+ API', version: 'v1' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

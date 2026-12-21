import { createHmac } from 'node:crypto';
import supertest from 'supertest';
import { createApp } from '../src/app';
import { loadEnv, type Env } from '../src/config/env';
import type { AppDeps } from '../src/context';
import type { Db } from '../src/database/driver';
import { runMigrations } from '../src/database/migrate';
import { createPGliteDb } from '../src/database/pglite-driver';
import { createPaymentProvider, type PaymentProvider } from '../src/integrations/payment-provider';
import { formatDateOnly } from '../src/shared/schedule';

export type TestContext = {
  app: ReturnType<typeof createApp>;
  db: Db;
  env: Env;
  provider: PaymentProvider;
  api: ReturnType<typeof supertest>;
  deps: AppDeps;
  close: () => Promise<void>;
};

export async function createTestContext(envOverrides: Record<string, string | undefined> = {}): Promise<TestContext> {
  const env = loadEnv({ ...process.env, ...envOverrides } as Record<string, string | undefined>);
  const db = await createPGliteDb();
  await runMigrations(db);
  const provider = createPaymentProvider(env);
  const app = createApp({ db, env, paymentProvider: provider });
  const api = supertest(app);
  return { app, db, env, provider, api, deps: { db, env, paymentProvider: provider }, close: () => db.close() };
}

export const bearer = (token: string) => `Bearer ${token}`;

export type TestUser = {
  token: string;
  refreshToken: string;
  id: string;
  phone: string;
  firstName: string;
};

export async function signup(ctx: TestContext, phone: string, firstName: string, lastName = 'Test'): Promise<TestUser> {
  const send = await ctx.api.post('/api/v1/auth/send-otp').send({ phone });
  if (send.status !== 200) throw new Error(`send-otp failed: ${send.status} ${JSON.stringify(send.body)}`);
  const code = send.body.data.devCode as string;
  const verify = await ctx.api.post('/api/v1/auth/verify-otp').send({ phone, code });
  if (verify.status !== 200) throw new Error(`verify-otp failed: ${verify.status} ${JSON.stringify(verify.body)}`);
  const token = verify.body.data.accessToken as string;
  const refreshToken = verify.body.data.refreshToken as string;
  const patched = await ctx.api
    .patch('/api/v1/users/me')
    .set('Authorization', bearer(token))
    .send({ firstName, lastName });
  if (patched.status !== 200) throw new Error(`patch me failed: ${patched.status} ${JSON.stringify(patched.body)}`);
  return { token, refreshToken, id: verify.body.data.user.id, phone: verify.body.data.user.phone, firstName };
}

export function futureDate(days = 7): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() + days));
  return formatDateOnly(d);
}

export async function addVerifiedPaymentMethod(
  ctx: TestContext,
  user: TestUser,
  operator: 'MTN_MOMO' | 'AIRTEL_MONEY' = 'MTN_MOMO',
  phone = '+242061234567',
): Promise<string> {
  const created = await ctx.api
    .post('/api/v1/users/me/payment-methods')
    .set('Authorization', bearer(user.token))
    .send({ operator, phone });
  if (created.status !== 201) throw new Error(`create payment method failed: ${created.status} ${JSON.stringify(created.body)}`);
  const methodId = created.body.data.paymentMethod.id as string;
  const verify = await ctx.api
    .post(`/api/v1/users/me/payment-methods/${methodId}/verify`)
    .set('Authorization', bearer(user.token))
    .send({ code: created.body.data.devCode });
  if (verify.status !== 200) throw new Error(`verify payment method failed: ${verify.status} ${JSON.stringify(verify.body)}`);
  return methodId;
}

export async function sendWebhook(
  ctx: TestContext,
  payload: { eventId: string; reference: string; status: string; type?: string; failureReason?: string },
  options: { provider?: string; secret?: string; signature?: string } = {},
) {
  const raw = JSON.stringify(payload);
  const signature =
    options.signature ??
    createHmac('sha256', options.secret ?? ctx.env.sandboxWebhookSecret).update(raw).digest('hex');
  return ctx.api
    .post(`/api/v1/payments/webhooks/${options.provider ?? 'sandbox'}`)
    .set('Content-Type', 'application/json')
    .set('x-provider-signature', signature)
    .send(raw);
}

export type ActiveGroupFixture = {
  owner: TestUser;
  marie: TestUser;
  jean: TestUser;
  esther: TestUser;
  members: TestUser[];
  groupId: string;
  cycleId: string;
  heads: any[];
  turns: any[];
};

/**
 * Reference scenario from the specification (5 heads):
 * Paul (owner) 1 head, Marie 2 heads, Jean 1 head, Esther 1 head.
 * Amount: 10 000 FCFA/week, cycle started.
 */
export async function setupActiveGroup(ctx: TestContext, options: { startCycle?: boolean } = {}): Promise<ActiveGroupFixture> {
  const owner = await signup(ctx, '+242061000001', 'Paul');
  const marie = await signup(ctx, '+242061000002', 'Marie');
  const jean = await signup(ctx, '+242061000003', 'Jean');
  const esther = await signup(ctx, '+242061000004', 'Esther');

  const groupRes = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Famille' });
  if (groupRes.status !== 201) throw new Error(`create group failed: ${groupRes.status} ${JSON.stringify(groupRes.body)}`);
  const groupId = groupRes.body.data.group.id as string;

  const patch = await ctx.api
    .patch(`/api/v1/groups/${groupId}`)
    .set('Authorization', bearer(owner.token))
    .send({ contributionAmountPerHead: 10000, frequency: 'WEEKLY', startDate: futureDate(7) });
  if (patch.status !== 200) throw new Error(`patch group failed: ${patch.status} ${JSON.stringify(patch.body)}`);
  const cycleId = patch.body.data.cycle.id as string;

  const inviteAndAccept = async (user: TestUser, headCount: number) => {
    const inv = await ctx.api
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', bearer(owner.token))
      .send({ maxUses: 1 });
    if (inv.status !== 201) throw new Error(`invite failed: ${inv.status} ${JSON.stringify(inv.body)}`);
    const accept = await ctx.api
      .post(`/api/v1/invitations/${inv.body.data.invitation.code}/accept`)
      .set('Authorization', bearer(user.token))
      .send({ headCount });
    if (accept.status !== 201) throw new Error(`accept failed: ${accept.status} ${JSON.stringify(accept.body)}`);
  };
  await inviteAndAccept(marie, 2);
  await inviteAndAccept(jean, 1);
  await inviteAndAccept(esther, 1);

  // Heads list, then manual turn order: Paul, Marie (head 1), Jean, Esther, Marie (head 2).
  const headsRes = await ctx.api.get(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token));
  const heads: any[] = headsRes.body.data.heads;
  const byUser = (userId: string) => heads.filter((h) => h.userId === userId).sort((a, b) => a.headNumber - b.headNumber);
  const order = [...byUser(owner.id), ...byUser(marie.id).slice(0, 1), ...byUser(jean.id), ...byUser(esther.id), ...byUser(marie.id).slice(1)];

  const orderRes = await ctx.api
    .post(`/api/v1/cycles/${cycleId}/turn-order`)
    .set('Authorization', bearer(owner.token))
    .send({ mode: 'MANUAL', headIds: order.map((h) => h.id) });
  if (orderRes.status !== 200) throw new Error(`turn order failed: ${orderRes.status} ${JSON.stringify(orderRes.body)}`);

  const turns: any[] = orderRes.body.data.turns;
  if (options.startCycle === false) {
    return { owner, marie, jean, esther, members: [owner, marie, jean, esther], groupId, cycleId, heads, turns };
  }

  // Propose then confirm.
  const propose = await ctx.api.post(`/api/v1/cycles/${cycleId}/validate`).set('Authorization', bearer(owner.token)).send({});
  if (propose.status !== 200) throw new Error(`propose failed: ${propose.status} ${JSON.stringify(propose.body)}`);
  for (const u of [marie, jean, esther]) {
    const confirm = await ctx.api.post(`/api/v1/cycles/${cycleId}/validate`).set('Authorization', bearer(u.token)).send({});
    if (confirm.status !== 200) throw new Error(`confirm failed: ${confirm.status} ${JSON.stringify(confirm.body)}`);
  }
  const start = await ctx.api.post(`/api/v1/cycles/${cycleId}/start`).set('Authorization', bearer(owner.token)).send({});
  if (start.status !== 200) throw new Error(`start failed: ${start.status} ${JSON.stringify(start.body)}`);
  return { owner, marie, jean, esther, members: [owner, marie, jean, esther], groupId, cycleId, heads, turns: start.body.data.turns };
}

/** Pay all unpaid contributions of a member for a given period (one payment). */
export async function payPeriodForUser(
  ctx: TestContext,
  user: TestUser,
  cycleId: string,
  periodNumber: number,
  operator: 'MTN_MOMO' | 'AIRTEL_MONEY' = 'MTN_MOMO',
) {
  const contribs = await ctx.api
    .get(`/api/v1/cycles/${cycleId}/contributions?periodNumber=${periodNumber}&userId=${user.id}&limit=50`)
    .set('Authorization', bearer(user.token));
  const ids = (contribs.body.data.contributions as any[]).filter((c) => c.userId === user.id && c.status !== 'PAID').map((c) => c.id);
  if (ids.length === 0) throw new Error('No unpaid contribution found');
  return ctx.api
    .post('/api/v1/payments/initiate')
    .set('Authorization', bearer(user.token))
    .send({ contributionIds: ids, operator, phone: user.phone });
}

export async function getPeriodContributions(ctx: TestContext, user: TestUser, cycleId: string, periodNumber: number) {
  const res = await ctx.api
    .get(`/api/v1/cycles/${cycleId}/contributions?periodNumber=${periodNumber}&limit=100`)
    .set('Authorization', bearer(user.token));
  return res.body.data.contributions as any[];
}

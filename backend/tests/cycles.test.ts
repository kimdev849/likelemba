import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  bearer,
  createTestContext,
  futureDate,
  getPeriodContributions,
  payPeriodForUser,
  sendWebhook,
  setupActiveGroup,
  signup,
  type TestContext,
} from './helpers';

async function confirmPeriodFully(ctx: TestContext, fx: any, periodNumber: number) {
  for (const user of fx.members) {
    const initiated = await payPeriodForUser(ctx, user, fx.cycleId, periodNumber);
    if (initiated.status !== 201) throw new Error(`initiate failed: ${initiated.status} ${JSON.stringify(initiated.body)}`);
    const payment = initiated.body.data.payment;
    const webhook = await sendWebhook(ctx, { eventId: `evt-${payment.id}`, reference: payment.reference, status: 'SUCCESS' });
    if (webhook.status !== 200) throw new Error(`webhook failed: ${webhook.status} ${JSON.stringify(webhook.body)}`);
    await ctx.db.query(`UPDATE payouts SET status = 'CREATED' WHERE status = 'CREATED'`); // no-op
  }
}

describe('Têtes, cycles, tours et cotisations', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('génère 5 tours et 25 cotisations pour 5 têtes sur 5 échéances', async () => {
    const fx = await setupActiveGroup(ctx);
    const turns = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}/turns`).set('Authorization', bearer(fx.owner.token));
    expect(turns.body.data.turns).toHaveLength(5);
    expect(turns.body.data.turns.map((t: any) => t.beneficiaryFirstName)).toEqual(['Paul', 'Marie', 'Jean', 'Esther', 'Marie']);
    expect(turns.body.data.turns.map((t: any) => t.status)).toEqual(['IN_PROGRESS', 'UPCOMING', 'UPCOMING', 'UPCOMING', 'UPCOMING']);
    expect(turns.body.data.turns[0].scheduledDate).toBe(futureDate(7));
    expect(turns.body.data.turns[1].scheduledDate).toBe(futureDate(14));

    const cycle = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}`).set('Authorization', bearer(fx.owner.token));
    expect(cycle.body.data.cycle.status).toBe('ACTIVE');
    expect(cycle.body.data.cycle.totalHeads).toBe(5);
    expect(cycle.body.data.cycle.expectedPot).toBe(50000);
    expect(cycle.body.data.periods).toHaveLength(5);
    for (const p of cycle.body.data.periods) {
      expect(p.expectedTotal).toBe(50000);
      expect(p.contributorsTotal).toBe(4);
    }

    const contribs = await getPeriodContributions(ctx, fx.owner, fx.cycleId, 1);
    expect(contribs).toHaveLength(5);
    expect(contribs.filter((c) => c.userId === fx.owner.id).map((c) => c.expectedAmount)).toEqual([10000]);
    expect(contribs.filter((c) => c.userId === fx.marie.id).map((c) => c.expectedAmount)).toEqual([10000, 10000]);
    expect(contribs.reduce((s, c) => s + c.expectedAmount, 0)).toBe(50000);
    expect(contribs.every((c) => c.status === 'TO_PAY')).toBe(true);

    const detail = await ctx.api.get(`/api/v1/groups/${fx.groupId}`).set('Authorization', bearer(fx.marie.token));
    expect(detail.body.data.group.status).toBe('ACTIVE');
    expect(detail.body.data.cycle.myHeads).toBe(2);
    expect(detail.body.data.cycle.myNextDue.amountDue).toBe(20000);
    expect(detail.body.data.cycle.myNextDue.headsCount).toBe(2);
    expect(detail.body.data.cycle.myNextDue.dueDate).toBe(futureDate(7));
    expect(detail.body.data.cycle.nextTurn.beneficiaryFirstName).toBe('Paul');
  });

  it('exige l’ordre complet, la validation de tous les membres puis verrouille le cycle', async () => {
    const fx = await setupActiveGroup(ctx, { startCycle: false });
    const cycle = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}`).set('Authorization', bearer(fx.owner.token));
    expect(cycle.body.data.cycle.status).toBe('DRAFT');

    // Member cannot confirm before the owner proposes.
    const early = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/validate`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('CYCLE_NOT_PROPOSED');

    // Remove the turn order -> proposal must fail.
    const heads = await ctx.api.get(`/api/v1/groups/${fx.groupId}/heads`).set('Authorization', bearer(fx.owner.token));
    const ordered = await ctx.api
      .post(`/api/v1/cycles/${fx.cycleId}/turn-order`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ mode: 'MANUAL', headIds: heads.body.data.heads.map((h: any) => h.id).slice(0, 3) });
    expect(ordered.status).toBe(400);
    expect(ordered.body.error.code).toBe('INVALID_TURN_ORDER');

    // Random draw accepted and recorded in history.
    const random = await ctx.api
      .post(`/api/v1/cycles/${fx.cycleId}/turn-order`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ mode: 'RANDOM' });
    expect(random.status).toBe(200);
    expect(random.body.data.turns).toHaveLength(5);
    const history = await ctx.api.get(`/api/v1/groups/${fx.groupId}/history`).set('Authorization', bearer(fx.owner.token));
    const orderEvent = history.body.data.events.find((e: any) => e.type === 'TURN_ORDER_SET');
    expect(orderEvent.metadata.mode).toBe('RANDOM');
    expect(orderEvent.metadata.order).toHaveLength(5);

    // Member cannot propose.
    const memberPropose = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/validate`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(memberPropose.status).toBe(409);

    const propose = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/validate`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(propose.status).toBe(200);
    expect(propose.body.data.action).toBe('PROPOSED');
    expect(propose.body.data.cycle.status).toBe('PENDING_VALIDATION');

    // Conditions are locked once proposed.
    const locked = await ctx.api
      .patch(`/api/v1/groups/${fx.groupId}`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ contributionAmountPerHead: 20000 });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('CYCLE_LOCKED');

    // Start refused before all confirmations.
    const tooEarly = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/start`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(tooEarly.status).toBe(409);
    expect(tooEarly.body.error.code).toBe('CYCLE_NOT_READY');

    await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/validate`).set('Authorization', bearer(fx.marie.token)).send({});
    await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/validate`).set('Authorization', bearer(fx.jean.token)).send({});
    const last = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/validate`).set('Authorization', bearer(fx.esther.token)).send({});
    expect(last.body.data.cycle.status).toBe('READY');

    // Member cannot start.
    const memberStart = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/start`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(memberStart.status).toBe(403);

    const start = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/start`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(start.status).toBe(200);
    expect(start.body.data.cycle.status).toBe('ACTIVE');

    // Locked after start.
    const orderAfterStart = await ctx.api
      .post(`/api/v1/cycles/${fx.cycleId}/turn-order`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ mode: 'RANDOM' });
    expect(orderAfterStart.status).toBe(409);
    expect(orderAfterStart.body.error.code).toBe('CYCLE_LOCKED');
    const headsAfterStart = await ctx.api
      .post(`/api/v1/groups/${fx.groupId}/heads`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ count: 1 });
    expect(headsAfterStart.status).toBe(409);
    const restart = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/start`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(restart.status).toBe(409);
    expect(restart.body.error.code).toBe('CYCLE_ALREADY_STARTED');
  });

  it('termine le cycle après tous les versements et crée un nouveau cycle indépendant', async () => {
    const fx = await setupActiveGroup(ctx);
    // Pay all 5 turns.
    for (let turn = 1; turn <= 5; turn += 1) {
      await confirmPeriodFully(ctx, fx, turn);
      const turnRow = await ctx.db.query<any>(
        'SELECT t.id, t.status, t.beneficiary_user_id FROM turns t WHERE t.cycle_id = $1 AND t.turn_number = $2',
        [fx.cycleId, turn],
      );
      expect(turnRow.rows[0].status).toBe('CONTRIBUTIONS_COMPLETE');
      const payout = await ctx.db.query<any>('SELECT * FROM payouts WHERE turn_id = $1', [turnRow.rows[0].id]);
      expect(payout.rows).toHaveLength(1);
      expect(payout.rows[0].status).toBe('CREATED');
      expect(Number(payout.rows[0].amount)).toBe(50000);

      const beneficiary = fx.members.find((m) => m.id === turnRow.rows[0].beneficiary_user_id)!;
      const methodId = await addMethod(ctx, beneficiary);
      const initiate = await ctx.api
        .post(`/api/v1/payouts/${payout.rows[0].id}/initiate`)
        .set('Authorization', bearer(beneficiary.token))
        .send({ paymentMethodId: methodId });
      expect(initiate.status).toBe(200);
      expect(initiate.body.data.payout.status).toBe('PENDING');
      const confirmed = await ctx.api.post(`/api/v1/payouts/${payout.rows[0].id}/verify`).set('Authorization', bearer(beneficiary.token)).send({});
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.data.payout.status).toBe('PENDING');

      const webhook = await sendWebhook(ctx, {
        eventId: `evt-out-${payout.rows[0].id}`,
        reference: payout.rows[0].internal_reference,
        status: 'SUCCESS',
      });
      expect(webhook.status).toBe(200);
      const paid = await ctx.db.query<any>('SELECT status FROM turns WHERE id = $1', [turnRow.rows[0].id]);
      expect(paid.rows[0].status).toBe('PAID');
    }

    const complete = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/complete`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(complete.status).toBe(200);
    expect(complete.body.data.cycle.status).toBe('COMPLETED');

    const group = await ctx.api.get(`/api/v1/groups/${fx.groupId}`).set('Authorization', bearer(fx.owner.token));
    expect(group.body.data.group.status).toBe('COMPLETED');
    expect(group.body.data.cycles).toHaveLength(1);
    expect(group.body.data.cycles[0].status).toBe('COMPLETED');
    expect(group.body.data.cycles[0].progress.percent).toBe(100);

    // Old history is still readable.
    const oldContribs = await getPeriodContributions(ctx, fx.owner, fx.cycleId, 1);
    expect(oldContribs.every((c) => c.status === 'PAID')).toBe(true);

    // New cycle.
    const next = await ctx.api
      .post(`/api/v1/groups/${fx.groupId}/cycles`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ startDate: futureDate(10) });
    expect(next.status).toBe(201);
    expect(next.body.data.cycle.cycleNumber).toBe(2);
    expect(next.body.data.cycle.status).toBe('DRAFT');
    expect(next.body.data.cycle.amountPerHead).toBe(10000);
    expect(next.body.data.cycle.frequency).toBe('WEEKLY');
    expect(next.body.data.cycle.totalHeads).toBe(5);
    const nextCycleId = next.body.data.cycle.id;

    // Only one live cycle at a time.
    const duplicate = await ctx.api.post(`/api/v1/groups/${fx.groupId}/cycles`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CYCLE_IN_PROGRESS');

    // Old cycle rows are untouched and independent.
    const oldCycle = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}`).set('Authorization', bearer(fx.owner.token));
    expect(oldCycle.body.data.cycle.status).toBe('COMPLETED');
    const newCycle = await ctx.api.get(`/api/v1/cycles/${nextCycleId}`).set('Authorization', bearer(fx.owner.token));
    expect(newCycle.body.data.cycle.status).toBe('DRAFT');
    const newContribs = await ctx.db.query<any>('SELECT count(*)::int AS c FROM contributions WHERE cycle_id = $1', [nextCycleId]);
    expect(newContribs.rows[0].c).toBe(0);

    // New cycle must be validated again before starting.
    const heads = await ctx.api.get(`/api/v1/groups/${fx.groupId}/heads`).set('Authorization', bearer(fx.owner.token));
    expect(heads.body.data.totalHeads).toBe(5);
    const directStart = await ctx.api.post(`/api/v1/cycles/${nextCycleId}/start`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(directStart.status).toBe(409);
    const propose = await ctx.api.post(`/api/v1/cycles/${nextCycleId}/validate`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(propose.status).toBe(400);
    expect(propose.body.error.code).toBe('TURN_ORDER_INCOMPLETE');

    const cyclesList = await ctx.api.get(`/api/v1/groups/${fx.groupId}/cycles`).set('Authorization', bearer(fx.owner.token));
    expect(cyclesList.body.data.cycles.map((c: any) => c.cycleNumber)).toEqual([2, 1]);
  });

  it('refuse de terminer un cycle dont les tours ne sont pas versés', async () => {
    const fx = await setupActiveGroup(ctx);
    const complete = await ctx.api.post(`/api/v1/cycles/${fx.cycleId}/complete`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(complete.status).toBe(409);
    expect(complete.body.error.code).toBe('TURNS_NOT_COMPLETED');
    expect(complete.body.error.details.remainingTurns).toBe(5);
  });

  it('refuse de démarrer avec un seul membre', async () => {
    const owner = await signup(ctx, '+242061500001', 'Solo');
    const group = await ctx.api.post('/api/v1/groups').set('Authorization', bearer(owner.token)).send({ name: 'Solo' });
    const groupId = group.body.data.group.id;
    const patch = await ctx.api
      .patch(`/api/v1/groups/${groupId}`)
      .set('Authorization', bearer(owner.token))
      .send({ contributionAmountPerHead: 5000, frequency: 'WEEKLY', startDate: futureDate(7) });
    const cycleId = patch.body.data.cycle.id;
    await ctx.api.post(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token)).send({ count: 1 });
    const heads = await ctx.api.get(`/api/v1/groups/${groupId}/heads`).set('Authorization', bearer(owner.token));
    await ctx.api
      .post(`/api/v1/cycles/${cycleId}/turn-order`)
      .set('Authorization', bearer(owner.token))
      .send({ mode: 'MANUAL', headIds: heads.body.data.heads.map((h: any) => h.id) });
    const propose = await ctx.api.post(`/api/v1/cycles/${cycleId}/validate`).set('Authorization', bearer(owner.token)).send({});
    expect(propose.status).toBe(400);
    expect(propose.body.error.code).toBe('NOT_ENOUGH_MEMBERS');
  });
});

async function addMethod(ctx: TestContext, user: { token: string }): Promise<string> {
  const created = await ctx.api
    .post('/api/v1/users/me/payment-methods')
    .set('Authorization', bearer(user.token))
    .send({ operator: 'MTN_MOMO', phone: '+242061234567' });
  if (created.status === 409 || created.status === 400) {
    const list = await ctx.api.get('/api/v1/users/me/payment-methods').set('Authorization', bearer(user.token));
    const existing = list.body.data.paymentMethods.find((m: any) => m.verified);
    if (existing) return existing.id;
  }
  const methodId = created.body.data.paymentMethod.id;
  if (!created.body.data.paymentMethod.verified) {
    await ctx.api
      .post(`/api/v1/users/me/payment-methods/${methodId}/verify`)
      .set('Authorization', bearer(user.token))
      .send({ code: created.body.data.devCode });
  }
  return methodId;
}

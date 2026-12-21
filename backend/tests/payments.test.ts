import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addVerifiedPaymentMethod,
  bearer,
  createTestContext,
  getPeriodContributions,
  sendWebhook,
  setupActiveGroup,
  type TestContext,
} from './helpers';

async function periodIdsFor(ctx: TestContext, token: string, cycleId: string, userId: string, periodNumber: number) {
  const res = await ctx.api
    .get(`/api/v1/cycles/${cycleId}/contributions?periodNumber=${periodNumber}&userId=${userId}&limit=50`)
    .set('Authorization', bearer(token));
  return (res.body.data.contributions as any[]).map((c) => c.id);
}

async function initiate(ctx: TestContext, token: string, contributionIds: string[], operator = 'MTN_MOMO', phone?: string) {
  return ctx.api
    .post('/api/v1/payments/initiate')
    .set('Authorization', bearer(token))
    .send({ contributionIds, operator, ...(phone ? { phone } : {}) });
}

describe('Paiements Mobile Money (sandbox)', () => {
  let ctx: TestContext;
  beforeEach(async () => {
    ctx = await createTestContext();
  });
  afterEach(async () => {
    await ctx.close();
  });

  it('donne un devis sans commission par défaut et calcule les frais configurés', async () => {
    const fx = await setupActiveGroup(ctx);
    const marieIds = await periodIdsFor(ctx, fx.marie.token, fx.cycleId, fx.marie.id, 1);

    const quote = await ctx.api
      .post('/api/v1/payments/quote')
      .set('Authorization', bearer(fx.marie.token))
      .send({ contributionIds: marieIds, operator: 'MTN_MOMO' });
    expect(quote.status).toBe(200);
    expect(quote.body.data.quote.amount).toBe(20000);
    expect(quote.body.data.quote.headsCount).toBe(2);
    expect(quote.body.data.quote.providerFee).toBe(0);
    expect(quote.body.data.quote.platformFee).toBe(0);
    expect(quote.body.data.quote.totalDebited).toBe(20000);
    expect(quote.body.data.quote.commissionEnabled).toBe(false);
    expect(quote.body.data.quote.currency).toBe('XAF');

    const feeCtx = await createTestContext({
      NODE_ENV: 'development',
      PAYMENT_MODE: 'sandbox',
      PROVIDER_FEE_FLAT: '100',
      COMMISSION_ENABLED: 'true',
      COMMISSION_RATE_BPS: '100',
    });
    try {
      const fx2 = await setupActiveGroup(feeCtx);
      const ids = await periodIdsFor(feeCtx, fx2.marie.token, fx2.cycleId, fx2.marie.id, 1);
      const withFees = await feeCtx.api
        .post('/api/v1/payments/quote')
        .set('Authorization', bearer(fx2.marie.token))
        .send({ contributionIds: ids, operator: 'MTN_MOMO' });
      expect(withFees.status).toBe(200);
      expect(withFees.body.data.quote.providerFee).toBe(100);
      expect(withFees.body.data.quote.platformFee).toBe(200);
      expect(withFees.body.data.quote.totalDebited).toBe(20300);
      expect(withFees.body.data.quote.commissionEnabled).toBe(true);

      // Another member's contribution cannot be quoted.
      const paulIds = await periodIdsFor(feeCtx, fx2.owner.token, fx2.cycleId, fx2.owner.id, 1);
      const forbidden = await feeCtx.api
        .post('/api/v1/payments/quote')
        .set('Authorization', bearer(fx2.marie.token))
        .send({ contributionIds: paulIds, operator: 'MTN_MOMO' });
      expect(forbidden.status).toBe(403);
    } finally {
      await feeCtx.close();
    }
  });

  it('initie un paiement en attente, bloque le doublon et confirme uniquement sur webhook valide', async () => {
    const fx = await setupActiveGroup(ctx);
    const marieIds = await periodIdsFor(ctx, fx.marie.token, fx.cycleId, fx.marie.id, 1);

    const first = await initiate(ctx, fx.marie.token, marieIds, 'MTN_MOMO', '+242061234567');
    expect(first.status).toBe(201);
    const payment = first.body.data.payment;
    expect(payment.status).toBe('PENDING');
    expect(payment.amount).toBe(20000);
    expect(payment.items).toHaveLength(2);
    expect(payment.type).toBe('PAYMENT');

    const pendingContribs = await getPeriodContributions(ctx, fx.marie, fx.cycleId, 1);
    expect(pendingContribs.filter((c) => c.userId === fx.marie.id).every((c) => c.status === 'PENDING')).toBe(true);

    // Second attempt while pending → 409 with the pending payment id.
    const second = await initiate(ctx, fx.marie.token, marieIds, 'MTN_MOMO', '+242061234567');
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PAYMENT_ALREADY_PENDING');
    expect(second.body.error.details.paymentId).toBe(payment.id);

    // Verify before any provider outcome: still PENDING, never shown as paid.
    const verify = await ctx.api.post(`/api/v1/payments/${payment.id}/verify`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(verify.status).toBe(200);
    expect(verify.body.data.payment.status).toBe('PENDING');

    // Invalid signature is refused.
    const badSig = await sendWebhook(
      ctx,
      { eventId: 'evt-bad', reference: payment.reference, status: 'SUCCESS' },
      { signature: 'not-valid' },
    );
    expect(badSig.status).toBe(401);
    expect(badSig.body.error.code).toBe('WEBHOOK_INVALID_SIGNATURE');

    // Unknown provider is refused.
    const badProvider = await sendWebhook(
      ctx,
      { eventId: 'evt-bad', reference: payment.reference, status: 'SUCCESS' },
      { provider: 'mtn' },
    );
    expect(badProvider.status).toBe(404);

    // Valid success webhook.
    const success = await sendWebhook(ctx, { eventId: 'evt-success-1', reference: payment.reference, status: 'SUCCESS' });
    expect(success.status).toBe(200);
    expect(success.body.data.result).toBe('PAYMENT:SUCCEEDED');

    const detail = await ctx.api.get(`/api/v1/payments/${payment.id}`).set('Authorization', bearer(fx.marie.token));
    expect(detail.body.data.payment.status).toBe('SUCCEEDED');
    expect(detail.body.data.payment.receipt.application).toBe('LIKELEMBA+');
    expect(detail.body.data.payment.receipt.amount).toBe(20000);

    const paidContribs = (await getPeriodContributions(ctx, fx.marie, fx.cycleId, 1)).filter((c) => c.userId === fx.marie.id);
    expect(paidContribs.every((c) => c.status === 'PAID')).toBe(true);
    expect(paidContribs.every((c) => c.confirmedAmount === 10000)).toBe(true);
    expect(paidContribs.every((c) => c.paidAt)).toBe(true);

    // Same event id again → duplicate, no double credit.
    const duplicate = await sendWebhook(ctx, { eventId: 'evt-success-1', reference: payment.reference, status: 'SUCCESS' });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.data.duplicate).toBe(true);

    // A new FAILED event after SUCCEEDED never reverses the confirmed payment.
    const lateFailure = await sendWebhook(ctx, { eventId: 'evt-failed-late', reference: payment.reference, status: 'FAILED' });
    expect(lateFailure.status).toBe(200);
    expect(lateFailure.body.data.result).toBe('PAYMENT:SUCCEEDED');

    const stillPaid = (await getPeriodContributions(ctx, fx.marie, fx.cycleId, 1)).filter((c) => c.userId === fx.marie.id);
    expect(stillPaid.every((c) => c.status === 'PAID' && c.confirmedAmount === 10000)).toBe(true);

    // Exactly one payment confirmed notification.
    const notifs = await ctx.db.query<any>(
      `SELECT count(*)::int AS c FROM notifications WHERE user_id = $1 AND type = 'PAYMENT_CONFIRMED'`,
      [fx.marie.id],
    );
    expect(notifs.rows[0].c).toBe(1);
  });

  it('gère un paiement échoué sans créditer et permet de réessayer', async () => {
    const fx = await setupActiveGroup(ctx);
    const jeanIds = await periodIdsFor(ctx, fx.jean.token, fx.cycleId, fx.jean.id, 1);

    const first = await initiate(ctx, fx.jean.token, jeanIds, 'MTN_MOMO', '+242061234567');
    expect(first.status).toBe(201);
    const payment = first.body.data.payment;

    const failed = await sendWebhook(ctx, {
      eventId: 'evt-fail-1',
      reference: payment.reference,
      status: 'FAILED',
      failureReason: 'INSUFFICIENT_FUNDS',
    });
    expect(failed.status).toBe(200);
    expect(failed.body.data.result).toBe('PAYMENT:FAILED');

    const detail = await ctx.api.get(`/api/v1/payments/${payment.id}`).set('Authorization', bearer(fx.jean.token));
    expect(detail.body.data.payment.status).toBe('FAILED');
    expect(detail.body.data.payment.failureReason).toBe('INSUFFICIENT_FUNDS');

    const contribs = (await getPeriodContributions(ctx, fx.jean, fx.cycleId, 1)).filter((c) => c.userId === fx.jean.id);
    expect(contribs[0].status).toBe('TO_PAY');
    expect(contribs[0].confirmedAmount).toBe(0);
    expect(contribs[0].paidAt).toBeNull();

    const failedList = await ctx.api.get('/api/v1/payments?filter=failed').set('Authorization', bearer(fx.jean.token));
    expect(failedList.body.data.transactions.map((t: any) => t.id)).toContain(payment.id);

    // A new attempt is allowed after failure.
    const retry = await initiate(ctx, fx.jean.token, jeanIds, 'MTN_MOMO', '+242061234567');
    expect(retry.status).toBe(201);
    expect(retry.body.data.payment.id).not.toBe(payment.id);
    expect(retry.body.data.payment.status).toBe('PENDING');
  });

  it('gère un paiement partiel (une tête sur deux) sans clôturer le tour', async () => {
    const fx = await setupActiveGroup(ctx);
    const marieIds = await periodIdsFor(ctx, fx.marie.token, fx.cycleId, fx.marie.id, 1);
    expect(marieIds).toHaveLength(2);

    const partial = await initiate(ctx, fx.marie.token, [marieIds[0]], 'MTN_MOMO', '+242061234567');
    expect(partial.status).toBe(201);
    expect(partial.body.data.payment.amount).toBe(10000);
    const pay = partial.body.data.payment;
    const webhook = await sendWebhook(ctx, { eventId: 'evt-partial', reference: pay.reference, status: 'SUCCESS' });
    expect(webhook.body.data.result).toBe('PAYMENT:SUCCEEDED');

    const mine = (await getPeriodContributions(ctx, fx.marie, fx.cycleId, 1)).filter((c) => c.userId === fx.marie.id);
    expect(mine.filter((c) => c.status === 'PAID')).toHaveLength(1);
    expect(mine.filter((c) => c.status === 'TO_PAY')).toHaveLength(1);

    const detail = await ctx.api.get(`/api/v1/groups/${fx.groupId}`).set('Authorization', bearer(fx.marie.token));
    expect(detail.body.data.cycle.myNextDue.amountDue).toBe(10000);
    expect(detail.body.data.cycle.myNextDue.headsCount).toBe(1);
    expect(detail.body.data.cycle.myNextDue.status).toBe('PARTIALLY_PAID');

    const turns = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}/turns`).set('Authorization', bearer(fx.marie.token));
    expect(turns.body.data.turns[0].status).toBe('IN_PROGRESS');
  });

  it('clôture le tour et crée le versement quand la collecte est complète', async () => {
    const fx = await setupActiveGroup(ctx);
    for (const user of fx.members) {
      const ids = await periodIdsFor(ctx, user.token, fx.cycleId, user.id, 1);
      const res = await initiate(ctx, user.token, ids, 'MTN_MOMO', user.phone);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
      const payment = res.body.data.payment;
      const webhook = await sendWebhook(ctx, { eventId: `evt-full-${payment.id}`, reference: payment.reference, status: 'SUCCESS' });
      expect(webhook.status).toBe(200);
    }

    const turns = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}/turns`).set('Authorization', bearer(fx.owner.token));
    expect(turns.body.data.turns[0].status).toBe('CONTRIBUTIONS_COMPLETE');
    expect(turns.body.data.turns[1].status).toBe('IN_PROGRESS');

    const payouts = await ctx.db.query<any>('SELECT * FROM payouts WHERE cycle_id = $1', [fx.cycleId]);
    expect(payouts.rows).toHaveLength(1);
    expect(payouts.rows[0].status).toBe('CREATED');
    expect(Number(payouts.rows[0].amount)).toBe(50000);
    expect(payouts.rows[0].beneficiary_user_id).toBe(fx.owner.id);

    const notif = await ctx.db.query<any>(
      `SELECT * FROM notifications WHERE user_id = $1 AND type = 'COLLECTION_COMPLETE'`,
      [fx.owner.id],
    );
    expect(notif.rows).toHaveLength(1);

    // Beneficiary can see the payout detail.
    const detail = await ctx.api.get(`/api/v1/payouts/${payouts.rows[0].id}`).set('Authorization', bearer(fx.owner.token));
    expect(detail.status).toBe(200);
    expect(detail.body.data.payout.amount).toBe(50000);
    expect(detail.body.data.payout.status).toBe('CREATED');
  });

  it('exige une collecte complète et un numéro vérifié, puis verse après confirmation', async () => {
    const fx = await setupActiveGroup(ctx);
    // Pay all contributions of turn 1.
    for (const user of fx.members) {
      const ids = await periodIdsFor(ctx, user.token, fx.cycleId, user.id, 1);
      const res = await initiate(ctx, user.token, ids, 'MTN_MOMO', user.phone);
      const payment = res.body.data.payment;
      await sendWebhook(ctx, { eventId: `evt-t1-${payment.id}`, reference: payment.reference, status: 'SUCCESS' });
    }
    const payoutRow = (await ctx.db.query<any>('SELECT * FROM payouts WHERE cycle_id = $1', [fx.cycleId])).rows[0];
    expect(payoutRow.beneficiary_user_id).toBe(fx.owner.id);

    // Non-beneficiary cannot initiate.
    const notMine = await ctx.api
      .post(`/api/v1/payouts/${payoutRow.id}/initiate`)
      .set('Authorization', bearer(fx.marie.token))
      .send({});
    expect(notMine.status).toBe(403);
    expect(notMine.body.error.code).toBe('NOT_BENEFICIARY');

    // No verified payment method yet.
    const noMethod = await ctx.api
      .post(`/api/v1/payouts/${payoutRow.id}/initiate`)
      .set('Authorization', bearer(fx.owner.token))
      .send({});
    expect(noMethod.status).toBe(409);
    expect(noMethod.body.error.code).toBe('PAYMENT_METHOD_REQUIRED');

    const methodId = await addVerifiedPaymentMethod(ctx, fx.owner, 'MTN_MOMO', '+242061234567');
    const started = await ctx.api
      .post(`/api/v1/payouts/${payoutRow.id}/initiate`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ paymentMethodId: methodId });
    expect(started.status).toBe(200);
    expect(started.body.data.payout.status).toBe('PENDING');

    // Not marked paid on initiation: a pending payout is never shown as completed.
    const verifyPending = await ctx.api.post(`/api/v1/payouts/${payoutRow.id}/verify`).set('Authorization', bearer(fx.owner.token)).send({});
    expect(verifyPending.status).toBe(200);
    expect(verifyPending.body.data.payout.status).toBe('PENDING');

    const again = await ctx.api
      .post(`/api/v1/payouts/${payoutRow.id}/initiate`)
      .set('Authorization', bearer(fx.owner.token))
      .send({ paymentMethodId: methodId });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('PAYOUT_IN_PROGRESS');

    // Confirmation through signed webhook.
    const webhook = await sendWebhook(ctx, { eventId: 'evt-payout-1', reference: payoutRow.internal_reference, status: 'SUCCESS' });
    expect(webhook.status).toBe(200);
    expect(webhook.body.data.result).toBe('PAYOUT:SUCCEEDED');

    const paidPayout = await ctx.api.get(`/api/v1/payouts/${payoutRow.id}`).set('Authorization', bearer(fx.owner.token));
    expect(paidPayout.body.data.payout.status).toBe('SUCCEEDED');

    const turns = await ctx.api.get(`/api/v1/cycles/${fx.cycleId}/turns`).set('Authorization', bearer(fx.owner.token));
    expect(turns.body.data.turns[0].status).toBe('PAID');
    expect(turns.body.data.turns[1].status).toBe('IN_PROGRESS');

    const history = await ctx.api.get('/api/v1/payments?filter=payouts').set('Authorization', bearer(fx.owner.token));
    expect(history.body.data.transactions.some((t: any) => t.type === 'PAYOUT' && t.id === payoutRow.id)).toBe(true);

    // Another user cannot read or verify the payout.
    const otherRead = await ctx.api.get(`/api/v1/payouts/${payoutRow.id}`).set('Authorization', bearer(fx.marie.token));
    expect(otherRead.status).toBe(404);
    const otherVerify = await ctx.api.post(`/api/v1/payouts/${payoutRow.id}/verify`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(otherVerify.status).toBe(403);
  });

  it('refuse de verser avant la collecte complète et protège les paiements des autres utilisateurs', async () => {
    const fx = await setupActiveGroup(ctx);
    // Create a payout for turn 2 (beneficiary Marie) while collection is incomplete.
    const turn2 = fx.turns[1];
    const inserted = await ctx.db.query<any>(
      `INSERT INTO payouts (id, turn_id, cycle_id, group_id, beneficiary_user_id, provider, internal_reference, amount, currency, status)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, 'sandbox', 'OUT-MANUAL-TURN2', 50000, 'XAF', 'CREATED') RETURNING *`,
      [turn2.id, fx.cycleId, fx.groupId, fx.marie.id],
    );
    const manualPayout = inserted.rows[0];
    const methodId = await addVerifiedPaymentMethod(ctx, fx.marie, 'MTN_MOMO', '+242061234567');

    const incomplete = await ctx.api
      .post(`/api/v1/payouts/${manualPayout.id}/initiate`)
      .set('Authorization', bearer(fx.marie.token))
      .send({ paymentMethodId: methodId });
    expect(incomplete.status).toBe(409);
    expect(incomplete.body.error.code).toBe('COLLECTION_INCOMPLETE');
    expect(incomplete.body.error.details.contributionsPaid).toBe(0);
    expect(incomplete.body.error.details.contributionsTotal).toBe(5);

    // Payout row is left untouched in CREATED.
    const still = await ctx.db.query<any>('SELECT status FROM payouts WHERE id = $1', [manualPayout.id]);
    expect(still.rows[0].status).toBe('CREATED');

    // Payment privacy.
    const paulIds = await periodIdsFor(ctx, fx.owner.token, fx.cycleId, fx.owner.id, 1);
    const paulPayment = (await initiate(ctx, fx.owner.token, paulIds, 'MTN_MOMO', fx.owner.phone)).body.data.payment;
    const readOther = await ctx.api.get(`/api/v1/payments/${paulPayment.id}`).set('Authorization', bearer(fx.marie.token));
    expect(readOther.status).toBe(403);
    const verifyOther = await ctx.api.post(`/api/v1/payments/${paulPayment.id}/verify`).set('Authorization', bearer(fx.marie.token)).send({});
    expect(verifyOther.status).toBe(403);

    // Payout privacy: not revealed to another user.
    const payoutRead = await ctx.api.get(`/api/v1/payouts/${manualPayout.id}`).set('Authorization', bearer(fx.owner.token));
    expect(payoutRead.status).toBe(404);

    await ctx.db.query('DELETE FROM payouts WHERE id = $1', [manualPayout.id]);
  });
});

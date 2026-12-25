import type { Env } from '../../config/env';
import type { AppDeps } from '../../context';
import type { Db, Queryable } from '../../database/driver';
import { queryOne } from '../../database/sql';
import { AppError, badGateway, badRequest, conflict, forbidden, notFound } from '../../shared/errors';
import { addGroupEvent, notify, writeAudit } from '../../shared/events';
import { newId, reference } from '../../shared/ids';
import { logger } from '../../shared/logger';
import { computeCommission, CURRENCY } from '../../shared/money';
import { maskPhone, normalizePhone, type Operator } from '../../shared/phone';
import type { PaymentProvider, ProviderStatus } from '../../integrations/payment-provider/types';
import type { CycleRow } from '../groups/service';

export type PaymentRow = {
  id: string;
  user_id: string;
  group_id: string;
  provider: string;
  operator: Operator;
  phone: string;
  internal_reference: string;
  provider_reference: string | null;
  amount: number;
  provider_fee: number;
  platform_fee: number;
  total_debited: number;
  currency: string;
  status: string;
  provider_status: string | null;
  failure_reason: string | null;
  idempotency_key: string | null;
  created_at: Date;
  updated_at: Date;
};

const TERMINAL_STATUSES = ['SUCCEEDED', 'FAILED', 'EXPIRED', 'REVERSED', 'REFUND_PENDING', 'REFUNDED'];

export function quoteFees(env: Env, provider: PaymentProvider, amount: number, operator: Operator) {
  const { providerFee } = provider.quoteCollectionFee({ amount, operator });
  const platformFee = env.commissionEnabled ? computeCommission(amount, env.commissionRateBps) : 0;
  return { amount, providerFee, platformFee, totalDebited: amount + providerFee + platformFee, currency: CURRENCY };
}

export async function serializePayment(q: Queryable, payment: PaymentRow) {
  const group = await queryOne<{ name: string }>(q, 'SELECT name FROM groups WHERE id = $1', [payment.group_id]);
  const items = await q.query<any>(
    `SELECT pi.contribution_id, pi.amount, cp.period_number, cp.due_date, h.head_number
     FROM payment_items pi
     JOIN contributions c ON c.id = pi.contribution_id
     JOIN contribution_periods cp ON cp.id = c.contribution_period_id
     JOIN heads h ON h.id = c.head_id
     WHERE pi.payment_id = $1 ORDER BY cp.period_number ASC, h.head_number ASC`,
    [payment.id],
  );
  return {
    id: payment.id,
    type: 'PAYMENT' as const,
    reference: payment.internal_reference,
    providerReference: payment.provider_reference,
    provider: payment.provider,
    operator: payment.operator,
    phoneMasked: maskPhone(payment.phone),
    amount: Number(payment.amount),
    providerFee: Number(payment.provider_fee),
    platformFee: Number(payment.platform_fee),
    totalDebited: Number(payment.total_debited),
    currency: payment.currency,
    status: payment.status,
    providerStatus: payment.provider_status,
    failureReason: payment.failure_reason,
    groupId: payment.group_id,
    groupName: group?.name ?? null,
    createdAt: payment.created_at,
    updatedAt: payment.updated_at,
    items: items.rows.map((i: any) => ({
      contributionId: i.contribution_id,
      amount: Number(i.amount),
      periodNumber: i.period_number,
      dueDate: i.due_date instanceof Date ? i.due_date.toISOString().slice(0, 10) : String(i.due_date).slice(0, 10),
      headNumber: i.head_number,
    })),
    receipt: {
      application: 'LIKELEMBA+',
      reference: payment.internal_reference,
      providerReference: payment.provider_reference,
      groupName: group?.name ?? null,
      amount: Number(payment.amount),
      providerFee: Number(payment.provider_fee),
      platformFee: Number(payment.platform_fee),
      totalDebited: Number(payment.total_debited),
      currency: payment.currency,
      status: payment.status,
      date: payment.created_at,
    },
  };
}

export async function getPaymentDetail(q: Queryable, paymentId: string) {
  const payment = await queryOne<PaymentRow>(q, 'SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (!payment) throw notFound('PAYMENT_NOT_FOUND', 'Paiement introuvable.');
  return serializePayment(q, payment);
}

/** Fee preview for a set of contributions, before creating any transaction. */
export async function quotePayment(deps: AppDeps, userId: string, input: { contributionIds: string[]; operator: Operator }) {
  const { db, env, paymentProvider } = deps;
  const ids = [...new Set(input.contributionIds)];
  const contribs = await db.query<any>(
    `SELECT c.*, g.name AS group_name
     FROM contributions c JOIN cycles cy ON cy.id = c.cycle_id JOIN groups g ON g.id = cy.group_id
     WHERE c.id = ANY($1::uuid[])`,
    [ids],
  );
  if (contribs.rows.length !== ids.length) throw notFound('CONTRIBUTION_NOT_FOUND', 'Cotisation introuvable.');
  for (const c of contribs.rows) {
    if (c.user_id !== userId) throw forbidden('NOT_YOUR_CONTRIBUTION', 'Cette cotisation ne t’appartient pas.');
    if (c.status === 'PAID') throw conflict('CONTRIBUTION_ALREADY_PAID', 'Cette cotisation est déjà payée.');
  }
  const amount = contribs.rows.reduce(
    (sum: number, c: any) => sum + Math.max(0, Number(c.expected_amount) - Number(c.confirmed_amount)),
    0,
  );
  if (amount <= 0) throw conflict('NOTHING_TO_PAY', 'Aucun montant restant à payer.');
  const fees = quoteFees(env, paymentProvider, amount, input.operator);
  return {
    ...fees,
    headsCount: contribs.rows.length,
    groupName: contribs.rows[0]?.group_name ?? null,
    commissionEnabled: env.commissionEnabled,
  };
}

export type InitiatePaymentInput = {
  contributionIds: string[];
  operator: Operator;
  phone?: string;
  methodId?: string;
  idempotencyKey?: string;
};

export async function initiatePayment(deps: AppDeps, userId: string, input: InitiatePaymentInput) {
  const { db, env, paymentProvider } = deps;
  if (paymentProvider.mode === 'sandbox' && env.paymentMode === 'live') {
    throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Les paiements réels ne sont pas encore disponibles.');
  }
  const ids = [...new Set(input.contributionIds)];
  if (ids.length === 0) throw badRequest('NO_CONTRIBUTIONS', 'Aucune cotisation sélectionnée.');
  const normalizedPhone = input.phone ? normalizePhone(input.phone) : null;

  const created = await db.tx(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await queryOne<{ id: string }>(
        tx,
        'SELECT id FROM payments WHERE user_id = $1 AND idempotency_key = $2',
        [userId, input.idempotencyKey],
      );
      if (existing) return { paymentId: existing.id, replayed: true as const };
    }

    const contribs = await tx.query<any>(
      `SELECT c.*, cy.status AS cycle_status, cy.group_id, g.name AS group_name
       FROM contributions c
       JOIN cycles cy ON cy.id = c.cycle_id
       JOIN groups g ON g.id = cy.group_id
       WHERE c.id = ANY($1::uuid[])
       ORDER BY c.due_date ASC, c.created_at ASC
       FOR UPDATE OF c`,
      [ids],
    );
    if (contribs.rows.length !== ids.length) throw notFound('CONTRIBUTION_NOT_FOUND', 'Cotisation introuvable.');
    for (const c of contribs.rows) {
      if (c.user_id !== userId) throw forbidden('NOT_YOUR_CONTRIBUTION', 'Cette cotisation ne t’appartient pas.');
      if (c.cycle_status !== 'ACTIVE') throw conflict('CYCLE_NOT_ACTIVE', 'Ce cycle n’est pas actif.');
      if (c.status === 'PAID') throw conflict('CONTRIBUTION_ALREADY_PAID', 'Cette cotisation est déjà payée.');
      if (c.status === 'CANCELLED') throw conflict('CONTRIBUTION_CANCELLED', 'Cette cotisation est annulée.');
    }
    const groupIds = new Set(contribs.rows.map((c: any) => c.group_id));
    if (groupIds.size > 1) throw badRequest('MIXED_GROUPS', 'Un paiement ne peut couvrir qu’un seul groupe.');
    const groupId = [...groupIds][0] as string;

    // Never create a second payment while one is pending for the same contributions.
    const pending = await queryOne<{ id: string; status: string; created_at: Date; total_debited: number; operator: string }>(
      tx,
      `SELECT DISTINCT p.id, p.status, p.created_at, p.total_debited, p.operator
       FROM payments p JOIN payment_items pi ON pi.payment_id = p.id
       WHERE p.status IN ('CREATED','INITIATED','PENDING') AND pi.contribution_id = ANY($1::uuid[])
       ORDER BY p.created_at DESC LIMIT 1`,
      [ids],
    );
    if (pending) {
      throw conflict('PAYMENT_ALREADY_PENDING', 'Un paiement est déjà en cours pour cette cotisation. Vérifie son statut avant de réessayer.', {
        paymentId: pending.id,
        status: pending.status,
      });
    }

    const amount = contribs.rows.reduce(
      (sum: number, c: any) => sum + Math.max(0, Number(c.expected_amount) - Number(c.confirmed_amount)),
      0,
    );
    if (amount <= 0) throw conflict('NOTHING_TO_PAY', 'Aucun montant restant à payer.');

    // Resolve the debit number.
    let paymentPhone = normalizedPhone;
    if (input.methodId) {
      const method = await queryOne<any>(tx, 'SELECT * FROM payment_methods WHERE id = $1 AND user_id = $2', [input.methodId, userId]);
      if (!method) throw notFound('PAYMENT_METHOD_NOT_FOUND', 'Moyen de paiement introuvable.');
      if (!method.verified_at) throw conflict('PAYMENT_METHOD_NOT_VERIFIED', 'Ce numéro doit d’abord être vérifié.');
      if (method.provider !== input.operator) {
        throw badRequest('PAYMENT_METHOD_OPERATOR_MISMATCH', 'Ce numéro ne correspond pas à l’opérateur choisi.');
      }
      paymentPhone = method.phone;
    }
    if (!paymentPhone) {
      const method = await queryOne<any>(
        tx,
        `SELECT * FROM payment_methods WHERE user_id = $1 AND provider = $2 AND verified_at IS NOT NULL
         ORDER BY is_default DESC, created_at ASC LIMIT 1`,
        [userId, input.operator],
      );
      if (method) paymentPhone = method.phone;
    }
    if (!paymentPhone) {
      throw badRequest('PAYMENT_PHONE_REQUIRED', 'Indique le numéro Mobile Money à débiter.');
    }

    const fees = quoteFees(env, paymentProvider, amount, input.operator);
    const paymentId = newId();
    const internalReference = reference('PAY');
    await tx.query(
      `INSERT INTO payments (id, user_id, group_id, provider, operator, phone, internal_reference, amount, provider_fee, platform_fee, total_debited, currency, status, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'CREATED', $13)`,
      [
        paymentId,
        userId,
        groupId,
        paymentProvider.name,
        input.operator,
        paymentPhone,
        internalReference,
        fees.amount,
        fees.providerFee,
        fees.platformFee,
        fees.totalDebited,
        fees.currency,
        input.idempotencyKey ?? null,
      ],
    );
    for (const c of contribs.rows) {
      const due = Math.max(0, Number(c.expected_amount) - Number(c.confirmed_amount));
      await tx.query('INSERT INTO payment_items (id, payment_id, contribution_id, amount) VALUES ($1, $2, $3, $4)', [
        newId(),
        paymentId,
        c.id,
        due,
      ]);
    }
    await tx.query('INSERT INTO payment_fees (id, payment_id, provider_fee, platform_fee) VALUES ($1, $2, $3, $4)', [
      newId(),
      paymentId,
      fees.providerFee,
      fees.platformFee,
    ]);
    await writeAudit(tx, {
      actorId: userId,
      action: 'PAYMENT_CREATED',
      entityType: 'payment',
      entityId: paymentId,
      newValue: { amount, providerFee: fees.providerFee, platformFee: fees.platformFee, totalDebited: fees.totalDebited, operator: input.operator },
    });
    return {
      paymentId,
      replayed: false as const,
      internalReference,
      fees,
      operator: input.operator,
      phone: paymentPhone,
      groupName: contribs.rows[0].group_name as string,
    };
  });

  if (created.replayed) {
    return { payment: await getPaymentDetail(db, created.paymentId), replayed: true };
  }

  // Provider call outside the SQL transaction (never hold locks during a network call).
  let providerResult;
  try {
    providerResult = await paymentProvider.initiateCollection({
      reference: created.internalReference,
      amount: created.fees.amount,
      currency: created.fees.currency,
      operator: created.operator,
      phone: created.phone,
      description: `Cotisation LIKELEMBA+ — ${created.groupName}`,
    });
  } catch (error) {
    await db.tx(async (tx) => {
      await tx.query(`UPDATE payments SET status = 'FAILED', failure_reason = 'PROVIDER_ERROR', updated_at = now() WHERE id = $1 AND status = 'CREATED'`, [
        created.paymentId,
      ]);
      await tx.query(
        `UPDATE contributions SET status = CASE WHEN due_date < CURRENT_DATE THEN 'LATE' ELSE 'TO_PAY' END, updated_at = now()
         WHERE id = ANY($1::uuid[]) AND status = 'PENDING'`,
        [ids],
      );
      await writeAudit(tx, {
        actorId: userId,
        action: 'PAYMENT_PROVIDER_ERROR',
        entityType: 'payment',
        entityId: created.paymentId,
        newValue: { error: error instanceof Error ? error.message : String(error) },
      });
    });
    logger.error('payment_provider_error', {
      paymentId: created.paymentId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw badGateway('PAYMENT_PROVIDER_UNAVAILABLE', 'Le service de paiement est momentanément indisponible. Aucun paiement n’a été confirmé.');
  }

  await db.tx(async (tx) => {
    await tx.query(
      `UPDATE payments SET status = $2, provider_reference = COALESCE($3, provider_reference), provider_status = $4, updated_at = now()
       WHERE id = $1 AND status = 'CREATED'`,
      [
        created.paymentId,
        providerResult.status === 'PENDING' ? 'PENDING' : providerResult.status === 'SUCCEEDED' ? 'SUCCEEDED' : providerResult.status,
        providerResult.providerReference,
        providerResult.providerStatus,
      ],
    );
    await tx.query(
      `UPDATE contributions SET status = 'PENDING', updated_at = now()
       WHERE id = ANY($1::uuid[]) AND status IN ('TO_PAY','LATE','FAILED','PARTIALLY_PAID')`,
      [ids],
    );
  });

  if (providerResult.status !== 'PENDING') {
    await applyPaymentOutcome(db, env, created.paymentId, {
      status: providerResult.status,
      providerStatus: providerResult.providerStatus,
      providerReference: providerResult.providerReference,
      failureReason: providerResult.failureReason,
    });
  }

  return { payment: await getPaymentDetail(db, created.paymentId), replayed: false };
}

export type PaymentOutcome = {
  status: ProviderStatus;
  providerStatus?: string | null;
  providerReference?: string | null;
  failureReason?: string | null;
};

/**
 * Apply a provider outcome to a payment. Idempotent: terminal payments are
 * never changed again, and contributions are never counted twice.
 */
export async function applyPaymentOutcome(db: Db, env: Env, paymentId: string, outcome: PaymentOutcome) {
  return db.tx(async (tx) => {
    const payment = await queryOne<PaymentRow>(tx, 'SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId]);
    if (!payment) throw notFound('PAYMENT_NOT_FOUND', 'Paiement introuvable.');
    if (TERMINAL_STATUSES.includes(payment.status)) {
      return { paymentId, changed: false, status: payment.status };
    }
    if (outcome.status === 'PENDING') {
      await tx.query(
        `UPDATE payments SET
           status = CASE WHEN status IN ('CREATED','INITIATED') THEN 'PENDING' ELSE status END,
           provider_status = COALESCE($2, provider_status),
           provider_reference = COALESCE($3, provider_reference),
           updated_at = now()
         WHERE id = $1`,
        [paymentId, outcome.providerStatus ?? null, outcome.providerReference ?? null],
      );
      return { paymentId, changed: false, status: 'PENDING' };
    }

    const newStatus = outcome.status; // SUCCEEDED | FAILED | EXPIRED
    await tx.query(
      `UPDATE payments SET status = $2, provider_status = COALESCE($3, provider_status),
         provider_reference = COALESCE($4, provider_reference), failure_reason = $5, updated_at = now()
       WHERE id = $1`,
      [paymentId, newStatus, outcome.providerStatus ?? null, outcome.providerReference ?? null, outcome.failureReason ?? null],
    );

    const items = await tx.query<any>(
      `SELECT pi.contribution_id, pi.amount AS item_amount
       FROM payment_items pi JOIN contributions c ON c.id = pi.contribution_id
       WHERE pi.payment_id = $1 ORDER BY c.due_date ASC, c.created_at ASC`,
      [paymentId],
    );
    const payer = await queryOne<{ first_name: string | null }>(tx, 'SELECT first_name FROM users WHERE id = $1', [payment.user_id]);
    const group = await queryOne<{ name: string }>(tx, 'SELECT name FROM groups WHERE id = $1', [payment.group_id]);

    if (newStatus !== 'SUCCEEDED') {
      for (const item of items.rows) {
        await tx.query(
          `UPDATE contributions SET
             status = CASE WHEN due_date < CURRENT_DATE THEN 'LATE' ELSE 'TO_PAY' END,
             updated_at = now()
           WHERE id = $1 AND status = 'PENDING'`,
          [item.contribution_id],
        );
      }
      await notify(tx, env, {
        userId: payment.user_id,
        type: 'PAYMENT_FAILED',
        title: newStatus === 'EXPIRED' ? 'Paiement expiré' : 'Paiement échoué',
        message:
          newStatus === 'EXPIRED'
            ? 'Ta demande de paiement a expiré. Aucun montant n’a été confirmé. Tu peux réessayer.'
            : 'Le paiement n’a pas abouti. Tu peux vérifier le statut puis réessayer.',
        titleEn: newStatus === 'EXPIRED' ? 'Payment expired' : 'Payment failed',
        messageEn:
          newStatus === 'EXPIRED'
            ? 'Your payment request expired. No amount was confirmed. You can try again.'
            : 'The payment did not go through. Check the status and try again.',
        data: { paymentId, groupId: payment.group_id },
        dedupeKey: `payment:${paymentId}:failed`,
      });
      await writeAudit(tx, {
        actorId: payment.user_id,
        action: 'PAYMENT_FAILED',
        entityType: 'payment',
        entityId: paymentId,
        newValue: { status: newStatus, providerStatus: outcome.providerStatus ?? null, failureReason: outcome.failureReason ?? null },
      });
      return { paymentId, changed: true, status: newStatus };
    }

    // --- SUCCEEDED ---
    const touchedPeriods = new Map<string, { periodId: string }>();
    let cycleIdForEvent: string | null = null;
    for (const item of items.rows) {
      const contrib = await queryOne<any>(tx, 'SELECT * FROM contributions WHERE id = $1 FOR UPDATE', [item.contribution_id]);
      if (!contrib) continue;
      if (contrib.status === 'PAID') continue; // never count twice
      const expected = Number(contrib.expected_amount);
      const newConfirmed = Math.min(expected, Number(contrib.confirmed_amount) + Number(item.item_amount));
      const status = newConfirmed >= expected ? 'PAID' : 'PARTIALLY_PAID';
      await tx.query(
        `UPDATE contributions SET confirmed_amount = $2, status = $3,
           paid_at = CASE WHEN $3 = 'PAID' THEN now() ELSE paid_at END, updated_at = now()
         WHERE id = $1`,
        [contrib.id, newConfirmed, status],
      );
      touchedPeriods.set(contrib.contribution_period_id, { periodId: contrib.contribution_period_id });
      cycleIdForEvent = contrib.cycle_id;
    }

    for (const { periodId } of touchedPeriods.values()) {
      const remaining = await queryOne<{ c: number }>(
        tx,
        `SELECT count(*)::int AS c FROM contributions WHERE contribution_period_id = $1 AND status <> 'PAID'`,
        [periodId],
      );
      if ((remaining?.c ?? 0) > 0) continue;

      const period = await queryOne<any>(tx, 'SELECT * FROM contribution_periods WHERE id = $1', [periodId]);
      cycleIdForEvent = period.cycle_id;
      await tx.query(`UPDATE contribution_periods SET status = 'CLOSED' WHERE id = $1`, [periodId]);
      const turn = await queryOne<any>(
        tx,
        'SELECT * FROM turns WHERE cycle_id = $1 AND turn_number = $2',
        [period.cycle_id, period.period_number],
      );
      if (turn && ['UPCOMING', 'IN_PROGRESS'].includes(turn.status)) {
        await tx.query(`UPDATE turns SET status = 'CONTRIBUTIONS_COMPLETE', updated_at = now() WHERE id = $1`, [turn.id]);
        const existingPayout = await queryOne<{ id: string }>(tx, 'SELECT id FROM payouts WHERE turn_id = $1', [turn.id]);
        if (!existingPayout) {
          const collected = await queryOne<{ total: number }>(
            tx,
            'SELECT COALESCE(sum(confirmed_amount), 0)::int AS total FROM contributions WHERE contribution_period_id = $1',
            [periodId],
          );
          const payoutId = newId();
          await tx.query(
            `INSERT INTO payouts (id, turn_id, cycle_id, group_id, beneficiary_user_id, provider, internal_reference, amount, currency, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'CREATED')`,
            [
              payoutId,
              turn.id,
              period.cycle_id,
              payment.group_id,
              turn.beneficiary_user_id,
              payment.provider,
              reference('OUT'),
              collected?.total ?? 0,
              payment.currency,
            ],
          );
          await notify(tx, env, {
            userId: turn.beneficiary_user_id,
            type: 'COLLECTION_COMPLETE',
            title: 'Collecte terminée pour ton tour',
            message: `La collecte du tour ${turn.turn_number} de « ${group?.name ?? 'ton groupe'} » est complète. Confirme ton numéro pour recevoir ta cagnotte.`,
            titleEn: 'Collection completed for your round',
            messageEn: `The collection for round ${turn.turn_number} in “${group?.name ?? 'your group'}” is complete. Confirm your number to receive your payout.`,
            data: { groupId: payment.group_id, payoutId, turnId: turn.id },
            dedupeKey: `payout:${payoutId}:collection-complete`,
          });
        }
        await addGroupEvent(tx, {
          groupId: payment.group_id,
          cycleId: period.cycle_id,
          actorId: null,
          type: 'TURN_COLLECTION_COMPLETE',
          message: `Collecte complète pour le tour ${period.period_number}.`,
          messageEn: `Collection complete for round ${period.period_number}.`,
          metadata: { turnId: turn.id, periodNumber: period.period_number },
        });
        await advanceTurn(tx, period.cycle_id, period.period_number);
      }
    }

    await addGroupEvent(tx, {
      groupId: payment.group_id,
      cycleId: cycleIdForEvent,
      actorId: payment.user_id,
      type: 'PAYMENT_CONFIRMED',
      message: `Paiement confirmé pour ${payer?.first_name ?? 'un membre'} (${Number(payment.amount).toLocaleString('fr-FR')} ${payment.currency}).`,
      messageEn: `Payment confirmed for ${payer?.first_name ?? 'a member'} (${Number(payment.amount).toLocaleString('en-US')} ${payment.currency}).`,
      metadata: { paymentId, amount: Number(payment.amount) },
    });
    await notify(tx, env, {
      userId: payment.user_id,
      type: 'PAYMENT_CONFIRMED',
      title: 'Paiement confirmé',
      message: `Ton paiement de ${Number(payment.amount).toLocaleString('fr-FR')} ${payment.currency} pour « ${group?.name ?? 'ton groupe'} » est confirmé.`,
      titleEn: 'Payment confirmed',
      messageEn: `Your payment of ${Number(payment.amount).toLocaleString('en-US')} ${payment.currency} for “${group?.name ?? 'your group'}” is confirmed.`,
      data: { paymentId, groupId: payment.group_id },
      dedupeKey: `payment:${paymentId}:succeeded`,
    });
    await writeAudit(tx, {
      actorId: payment.user_id,
      action: 'PAYMENT_CONFIRMED',
      entityType: 'payment',
      entityId: paymentId,
      newValue: { status: 'SUCCEEDED', providerStatus: outcome.providerStatus ?? null, providerReference: outcome.providerReference ?? null },
    });
    return { paymentId, changed: true, status: 'SUCCEEDED' };
  });
}

/** When a turn is finished (collect complete or paid), the next turn becomes current. */
export async function advanceTurn(q: Queryable, cycleId: string, completedTurnNumber: number): Promise<void> {
  await q.query(
    `UPDATE turns SET status = 'IN_PROGRESS', updated_at = now()
     WHERE cycle_id = $1 AND turn_number = $2 AND status = 'UPCOMING'`,
    [cycleId, completedTurnNumber + 1],
  );
}

export async function verifyPayment(deps: AppDeps, userId: string, paymentId: string, opts: { isAdmin?: boolean } = {}) {
  const { db, paymentProvider } = deps;
  const payment = await queryOne<PaymentRow>(db, 'SELECT * FROM payments WHERE id = $1', [paymentId]);
  if (!payment) throw notFound('PAYMENT_NOT_FOUND', 'Paiement introuvable.');
  if (payment.user_id !== userId && !opts.isAdmin) throw forbidden('NOT_YOUR_PAYMENT', 'Ce paiement ne t’appartient pas.');
  if (TERMINAL_STATUSES.includes(payment.status)) {
    return { payment: await getPaymentDetail(db, paymentId), checked: false };
  }
  let result;
  try {
    result = await paymentProvider.getTransactionStatus(payment.internal_reference);
  } catch (error) {
    logger.error('payment_verify_failed', {
      paymentId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw badGateway('PAYMENT_PROVIDER_UNAVAILABLE', 'Impossible de vérifier le statut pour le moment. Réessaie dans un instant.');
  }
  await applyPaymentOutcome(db, deps.env, paymentId, {
    status: result.status,
    providerStatus: result.providerStatus,
    providerReference: result.providerReference,
    failureReason: result.failureReason,
  });
  return { payment: await getPaymentDetail(db, paymentId), checked: true };
}

/**
 * Process a provider webhook: verified, stored once (event id), then applied.
 */
export async function processWebhook(
  deps: AppDeps,
  providerName: string,
  headers: Record<string, string | string[] | undefined>,
  rawBody: Buffer | string,
) {
  const { db, env, paymentProvider } = deps;
  if (providerName !== paymentProvider.name) {
    throw notFound('WEBHOOK_UNKNOWN_PROVIDER', 'Prestataire inconnu.');
  }
  const event = paymentProvider.verifyWebhook(headers, rawBody);

  const inserted = await db.tx(async (tx) => {
    const res = await tx.query<{ id: string }>(
      `INSERT INTO webhook_events (id, provider, event_id, event_type, payload)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (provider, event_id) DO NOTHING
       RETURNING id`,
      [
        newId(),
        paymentProvider.name,
        event.eventId,
        event.eventType,
        JSON.stringify({ reference: event.reference, status: event.status, providerStatus: event.providerStatus, failureReason: event.failureReason ?? null }),
      ],
    );
    if (res.rows.length > 0) return { wasInserted: true, eventRowId: res.rows[0].id };
    const existing = await queryOne<{ id: string; processed_at: Date | null }>(
      tx,
      'SELECT id, processed_at FROM webhook_events WHERE provider = $1 AND event_id = $2',
      [paymentProvider.name, event.eventId],
    );
    return { wasInserted: false, eventRowId: existing?.id ?? null, alreadyProcessed: Boolean(existing?.processed_at) };
  });

  if (!inserted.wasInserted && inserted.alreadyProcessed) {
    return { received: true, duplicate: true };
  }

  // Find the payment or payout targeted by the provider reference.
  const payment = await queryOne<{ id: string }>(
    db,
    'SELECT id FROM payments WHERE internal_reference = $1 OR provider_reference = $1',
    [event.reference],
  );
  const payout = payment
    ? undefined
    : await queryOne<{ id: string }>(db, 'SELECT id FROM payouts WHERE internal_reference = $1 OR provider_reference = $1', [event.reference]);

  let resultText = 'NOT_FOUND';
  if (payment) {
    const outcome = await applyPaymentOutcome(db, env, payment.id, {
      status: event.status,
      providerStatus: event.providerStatus,
      failureReason: event.failureReason,
    });
    resultText = `PAYMENT:${outcome.status}`;
  } else if (payout) {
    const { applyPayoutOutcome } = await import('../payouts/service');
    const outcome = await applyPayoutOutcome(db, env, payout.id, {
      status: event.status,
      providerStatus: event.providerStatus,
      failureReason: event.failureReason,
    });
    resultText = `PAYOUT:${outcome.status}`;
  } else {
    logger.warn('webhook_reference_not_found', { provider: providerName, eventId: event.eventId, reference: event.reference });
  }

  if (inserted.eventRowId) {
    await db.query('UPDATE webhook_events SET processed_at = now(), processing_result = $2 WHERE id = $1', [
      inserted.eventRowId,
      resultText,
    ]);
  }
  return { received: true, duplicate: false, result: resultText };
}

export type TransactionFilter = 'all' | 'contributions' | 'payouts' | 'pending' | 'failed';

/**
 * Combined personal transaction history (payments + payouts), newest first.
 */
export async function listTransactions(
  q: Queryable,
  userId: string,
  filter: TransactionFilter,
  paging: { limit: number; offset: number },
) {
  const paymentStatusFilter: Record<TransactionFilter, string | null> = {
    all: null,
    contributions: null,
    payouts: 'NONE',
    pending: `p.status IN ('CREATED','INITIATED','PENDING')`,
    failed: `p.status IN ('FAILED','EXPIRED')`,
  };
  const payoutStatusFilter: Record<TransactionFilter, string | null> = {
    all: null,
    contributions: 'NONE',
    payouts: null,
    pending: `po.status IN ('CREATED','INITIATED','PENDING','VERIFICATION_REQUIRED')`,
    failed: `po.status IN ('FAILED','EXPIRED')`,
  };

  const items: any[] = [];
  let totalPayments = 0;
  let totalPayouts = 0;

  if (paymentStatusFilter[filter] !== 'NONE') {
    const where = `p.user_id = $1${paymentStatusFilter[filter] ? ` AND ${paymentStatusFilter[filter]}` : ''}`;
    const cnt = await queryOne<{ c: number }>(q, `SELECT count(*)::int AS c FROM payments p WHERE ${where}`, [userId]);
    totalPayments = cnt?.c ?? 0;
    const rows = await q.query<any>(
      `SELECT p.id, p.status, p.amount, p.total_debited, p.currency, p.operator, p.created_at, p.internal_reference, g.name AS group_name
       FROM payments p LEFT JOIN groups g ON g.id = p.group_id
       WHERE ${where} ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,
      [userId, paging.limit + paging.offset, 0],
    );
    for (const r of rows.rows) {
      items.push({
        id: r.id,
        type: 'PAYMENT',
        reference: r.internal_reference,
        groupName: r.group_name,
        amount: Number(r.amount),
        totalDebited: Number(r.total_debited),
        currency: r.currency,
        operator: r.operator,
        status: r.status,
        createdAt: r.created_at,
      });
    }
  }

  if (payoutStatusFilter[filter] !== 'NONE') {
    const where = `po.beneficiary_user_id = $1${payoutStatusFilter[filter] ? ` AND ${payoutStatusFilter[filter]}` : ''}`;
    const cnt = await queryOne<{ c: number }>(q, `SELECT count(*)::int AS c FROM payouts po WHERE ${where}`, [userId]);
    totalPayouts = cnt?.c ?? 0;
    const rows = await q.query<any>(
      `SELECT po.id, po.status, po.amount, po.currency, po.operator, po.created_at, po.internal_reference, g.name AS group_name, t.turn_number
       FROM payouts po LEFT JOIN groups g ON g.id = po.group_id LEFT JOIN turns t ON t.id = po.turn_id
       WHERE ${where} ORDER BY po.created_at DESC LIMIT $2 OFFSET $3`,
      [userId, paging.limit + paging.offset, 0],
    );
    for (const r of rows.rows) {
      items.push({
        id: r.id,
        type: 'PAYOUT',
        reference: r.internal_reference,
        groupName: r.group_name,
        turnNumber: r.turn_number,
        amount: Number(r.amount),
        currency: r.currency,
        operator: r.operator,
        status: r.status,
        createdAt: r.created_at,
      });
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const total = totalPayments + totalPayouts;
  return {
    transactions: items.slice(paging.offset, paging.offset + paging.limit),
    total,
  };
}

export type { CycleRow };

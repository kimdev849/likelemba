import type { Env } from '../../config/env';
import type { AppDeps } from '../../context';
import type { Db, Queryable } from '../../database/driver';
import { queryOne } from '../../database/sql';
import type { ProviderStatus } from '../../integrations/payment-provider/types';
import { AppError, badGateway, badRequest, conflict, forbidden, notFound } from '../../shared/errors';
import { addGroupEvent, notify, writeAudit } from '../../shared/events';
import { newId } from '../../shared/ids';
import { logger } from '../../shared/logger';
import { maskPhone, type Operator } from '../../shared/phone';
import { advanceTurn } from '../payments/service';

export type PayoutRow = {
  id: string;
  turn_id: string;
  cycle_id: string;
  group_id: string;
  beneficiary_user_id: string;
  provider: string;
  operator: Operator | null;
  phone: string | null;
  payment_method_id: string | null;
  internal_reference: string;
  provider_reference: string | null;
  amount: number;
  provider_fee: number;
  currency: string;
  status: string;
  provider_status: string | null;
  failure_reason: string | null;
  created_at: Date;
  updated_at: Date;
};

export async function serializePayout(q: Queryable, payout: PayoutRow) {
  const extra = await queryOne<any>(
    q,
    `SELECT g.name AS group_name, t.turn_number, t.status AS turn_status
     FROM turns t JOIN groups g ON g.id = $2 WHERE t.id = $1`,
    [payout.turn_id, payout.group_id],
  );
  return {
    id: payout.id,
    type: 'PAYOUT' as const,
    reference: payout.internal_reference,
    providerReference: payout.provider_reference,
    provider: payout.provider,
    operator: payout.operator,
    phoneMasked: payout.phone ? maskPhone(payout.phone) : null,
    paymentMethodId: payout.payment_method_id,
    amount: Number(payout.amount),
    providerFee: Number(payout.provider_fee),
    currency: payout.currency,
    status: payout.status,
    providerStatus: payout.provider_status,
    failureReason: payout.failure_reason,
    groupId: payout.group_id,
    groupName: extra?.group_name ?? null,
    turnId: payout.turn_id,
    turnNumber: extra?.turn_number ?? null,
    turnStatus: extra?.turn_status ?? null,
    beneficiaryUserId: payout.beneficiary_user_id,
    createdAt: payout.created_at,
    updatedAt: payout.updated_at,
    receipt: {
      application: 'LIKELEMBA+',
      reference: payout.internal_reference,
      providerReference: payout.provider_reference,
      groupName: extra?.group_name ?? null,
      turnNumber: extra?.turn_number ?? null,
      amount: Number(payout.amount),
      providerFee: Number(payout.provider_fee),
      currency: payout.currency,
      status: payout.status,
      date: payout.created_at,
    },
  };
}

export async function getPayoutDetail(q: Queryable, payoutId: string) {
  const payout = await queryOne<PayoutRow>(q, 'SELECT * FROM payouts WHERE id = $1', [payoutId]);
  if (!payout) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
  return serializePayout(q, payout);
}

export async function listPayouts(
  q: Queryable,
  userId: string,
  paging: { limit: number; offset: number },
) {
  const total = await queryOne<{ c: number }>(q, 'SELECT count(*)::int AS c FROM payouts WHERE beneficiary_user_id = $1', [userId]);
  const rows = await q.query<PayoutRow>(
    `SELECT * FROM payouts WHERE beneficiary_user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [userId, paging.limit, paging.offset],
  );
  const payouts = [];
  for (const row of rows.rows) payouts.push(await serializePayout(q, row));
  return { payouts, total: total?.c ?? 0 };
}

/**
 * Initiate the payout of a turn to its beneficiary.
 * Default release rule: the collection must be complete (all contributions of
 * the turn's period are PAID). Incomplete-collection rules are a product
 * decision and are not invented here.
 */
export async function initiatePayout(deps: AppDeps, userId: string, payoutId: string, input: { paymentMethodId?: string }) {
  const { db, env, paymentProvider } = deps;
  if (paymentProvider.mode === 'sandbox' && env.paymentMode === 'live') {
    throw new AppError(503, 'PAYMENTS_UNAVAILABLE', 'Les versements réels ne sont pas encore disponibles.');
  }

  const prepared = await db.tx(async (tx) => {
    const payout = await queryOne<PayoutRow>(tx, 'SELECT * FROM payouts WHERE id = $1 FOR UPDATE', [payoutId]);
    if (!payout) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
    if (payout.beneficiary_user_id !== userId) {
      throw forbidden('NOT_BENEFICIARY', 'Seul le bénéficiaire du tour peut demander ce versement.');
    }
    if (payout.status === 'SUCCEEDED') throw conflict('PAYOUT_ALREADY_PAID', 'Ce versement est déjà confirmé.');
    if (!['CREATED', 'FAILED', 'EXPIRED'].includes(payout.status)) {
      throw conflict('PAYOUT_IN_PROGRESS', 'Ce versement est déjà en cours de traitement.');
    }

    const turn = await queryOne<any>(tx, 'SELECT * FROM turns WHERE id = $1 AND cycle_id = $2', [payout.turn_id, payout.cycle_id]);
    if (!turn) throw notFound('TURN_NOT_FOUND', 'Tour introuvable.');
    if (turn.status === 'PAID') throw conflict('PAYOUT_ALREADY_PAID', 'Ce tour a déjà été versé.');

    const cycle = await queryOne<any>(tx, 'SELECT * FROM cycles WHERE id = $1', [payout.cycle_id]);
    if (!cycle || cycle.status !== 'ACTIVE') throw conflict('CYCLE_NOT_ACTIVE', 'Le cycle n’est pas actif.');

    // Collection must be complete: no release while contributions are missing.
    const collection = await queryOne<{ total: number; paid: number; collected: number }>(
      tx,
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE c.status = 'PAID')::int AS paid,
              COALESCE(sum(c.confirmed_amount), 0)::int AS collected
       FROM contributions c JOIN contribution_periods cp ON cp.id = c.contribution_period_id
       WHERE cp.cycle_id = $1 AND cp.period_number = $2`,
      [cycle.id, turn.turn_number],
    );
    const incomplete = (collection?.total ?? 0) === 0 || collection?.paid !== collection?.total;
    if (incomplete) {
      throw conflict('COLLECTION_INCOMPLETE', 'La collecte du tour n’est pas encore complète. Le versement sera possible une fois toutes les cotisations confirmées.', {
        contributionsTotal: collection?.total ?? 0,
        contributionsPaid: collection?.paid ?? 0,
        collected: collection?.collected ?? 0,
      });
    }
    const gross = collection?.collected ?? 0;
    if (gross <= 0) throw conflict('NOTHING_TO_PAYOUT', 'Aucun montant collecté à verser.');

    // Resolve the verified receiving number.
    let method;
    if (input.paymentMethodId) {
      method = await queryOne<any>(tx, 'SELECT * FROM payment_methods WHERE id = $1 AND user_id = $2', [input.paymentMethodId, userId]);
      if (!method) throw notFound('PAYMENT_METHOD_NOT_FOUND', 'Moyen de réception introuvable.');
      if (!method.verified_at) {
        throw conflict('PAYMENT_METHOD_NOT_VERIFIED', 'Ce numéro doit être vérifié avant de recevoir une cagnotte.');
      }
    } else {
      method = await queryOne<any>(
        tx,
        `SELECT * FROM payment_methods WHERE user_id = $1 AND verified_at IS NOT NULL
         ORDER BY is_default DESC, created_at ASC LIMIT 1`,
        [userId],
      );
      if (!method) {
        throw conflict('PAYMENT_METHOD_REQUIRED', 'Ajoute et vérifie un numéro Mobile Money pour recevoir ta cagnotte.');
      }
    }
    const operator = method.provider as Operator;
    const phone = method.phone as string;

    const { providerFee } = paymentProvider.quotePayoutFee({ amount: gross, operator });
    const net = gross - providerFee;
    if (net <= 0) throw conflict('PAYOUT_AMOUNT_TOO_LOW', 'Le montant collecté est insuffisant pour couvrir les frais de versement.');

    await tx.query(
      `UPDATE payouts SET provider = $2, operator = $3, phone = $4, payment_method_id = $5,
         provider_fee = $6, amount = $7, status = 'INITIATED', provider_status = 'INITIATED',
         failure_reason = NULL, updated_at = now()
       WHERE id = $1`,
      [payout.id, paymentProvider.name, operator, phone, method.id, providerFee, net],
    );
    await tx.query('DELETE FROM payment_fees WHERE payout_id = $1', [payout.id]);
    await tx.query('INSERT INTO payment_fees (id, payout_id, provider_fee, platform_fee, currency) VALUES ($1, $2, $3, 0, $4)', [
      newId(),
      payout.id,
      providerFee,
      payout.currency,
    ]);
    await tx.query(
      `UPDATE turns SET status = 'PAYOUT_PENDING', updated_at = now() WHERE id = $1 AND status <> 'PAID'`,
      [payout.turn_id],
    );
    return { payout, gross, net, operator, phone };
  });

  let result;
  try {
    result = await paymentProvider.initiatePayout({
      reference: prepared.payout.internal_reference,
      amount: prepared.net,
      currency: prepared.payout.currency,
      operator: prepared.operator,
      phone: prepared.phone,
      description: `Cagnotte LIKELEMBA+ — tour ${prepared.payout.turn_id}`,
    });
  } catch (error) {
    await db.tx(async (tx) => {
      await tx.query(
        `UPDATE payouts SET status = 'FAILED', failure_reason = 'PROVIDER_ERROR', updated_at = now() WHERE id = $1 AND status = 'INITIATED'`,
        [payoutId],
      );
      await tx.query(`UPDATE turns SET status = 'CONTRIBUTIONS_COMPLETE', updated_at = now() WHERE id = $1 AND status = 'PAYOUT_PENDING'`, [
        prepared.payout.turn_id,
      ]);
      await writeAudit(tx, {
        actorId: userId,
        action: 'PAYOUT_PROVIDER_ERROR',
        entityType: 'payout',
        entityId: payoutId,
        newValue: { error: error instanceof Error ? error.message : String(error) },
      });
    });
    logger.error('payout_provider_error', {
      payoutId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw badGateway('PAYMENT_PROVIDER_UNAVAILABLE', 'Le service de versement est momentanément indisponible. Aucun versement n’a été confirmé.');
  }

  await db.tx(async (tx) => {
    await tx.query(
      `UPDATE payouts SET status = COALESCE($2, status), provider_reference = COALESCE($3, provider_reference),
         provider_status = $4, updated_at = now()
       WHERE id = $1 AND status = 'INITIATED'`,
      [
        payoutId,
        result.status === 'PENDING' ? 'PENDING' : result.status,
        result.providerReference,
        result.providerStatus,
      ],
    );
  });

  await applyPayoutOutcome(db, env, payoutId, {
    status: result.status === 'SUCCEEDED' ? 'PENDING' : result.status, // an init response never proves the payout succeeded
    providerStatus: result.providerStatus,
    providerReference: result.providerReference,
    failureReason: result.failureReason,
  });

  return { payout: await getPayoutDetail(db, payoutId) };
}

export type PayoutOutcome = {
  status: ProviderStatus;
  providerStatus?: string | null;
  providerReference?: string | null;
  failureReason?: string | null;
};

/**
 * Apply a provider outcome to a payout. A payout is marked SUCCEEDED only on
 * a confirmed provider outcome (webhook or verified status), never from the
 * initial response alone.
 */
export async function applyPayoutOutcome(db: Db, env: Env, payoutId: string, outcome: PayoutOutcome) {
  return db.tx(async (tx) => {
    const payout = await queryOne<PayoutRow>(tx, 'SELECT * FROM payouts WHERE id = $1 FOR UPDATE', [payoutId]);
    if (!payout) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
    if (payout.status === 'SUCCEEDED') {
      return { payoutId, changed: false, status: 'SUCCEEDED' };
    }
    const turn = await queryOne<any>(tx, 'SELECT * FROM turns WHERE id = $1', [payout.turn_id]);
    const group = await queryOne<{ name: string; owner_id: string }>(tx, 'SELECT name, owner_id FROM groups WHERE id = $1', [payout.group_id]);

    if (outcome.status === 'PENDING') {
      await tx.query(
        `UPDATE payouts SET status = 'PENDING', provider_status = COALESCE($2, provider_status),
           provider_reference = COALESCE($3, provider_reference), updated_at = now()
         WHERE id = $1 AND status <> 'SUCCEEDED'`,
        [payoutId, outcome.providerStatus ?? 'PENDING', outcome.providerReference ?? null],
      );
      await tx.query(`UPDATE turns SET status = 'PAYOUT_PENDING', updated_at = now() WHERE id = $1 AND status <> 'PAID'`, [payout.turn_id]);
      await notify(tx, env, {
        userId: payout.beneficiary_user_id,
        type: 'PAYOUT_PENDING',
        title: 'Versement en cours',
        message: `Ton versement pour « ${group?.name ?? 'ton groupe'} » est en cours de traitement.`,
        titleEn: 'Payout in progress',
        messageEn: `Your payout for “${group?.name ?? 'your group'}” is being processed.`,
        data: { payoutId, groupId: payout.group_id },
        dedupeKey: `payout:${payoutId}:pending:${outcome.providerStatus ?? 'PENDING'}`,
      });
      return { payoutId, changed: true, status: 'PENDING' };
    }

    if (outcome.status === 'SUCCEEDED') {
      await tx.query(
        `UPDATE payouts SET status = 'SUCCEEDED', provider_status = COALESCE($2, provider_status),
           provider_reference = COALESCE($3, provider_reference), updated_at = now()
         WHERE id = $1`,
        [payoutId, outcome.providerStatus ?? 'SUCCESS', outcome.providerReference ?? null],
      );
      await tx.query(`UPDATE turns SET status = 'PAID', updated_at = now() WHERE id = $1`, [payout.turn_id]);
      await advanceTurn(tx, payout.cycle_id, turn.turn_number);
      await addGroupEvent(tx, {
        groupId: payout.group_id,
        cycleId: payout.cycle_id,
        actorId: payout.beneficiary_user_id,
        type: 'PAYOUT_CONFIRMED',
        message: `Cagnotte du tour ${turn.turn_number} versée (${Number(payout.amount).toLocaleString('fr-FR')} ${payout.currency}).`,
        messageEn: `Round ${turn.turn_number} payout paid out (${Number(payout.amount).toLocaleString('en-US')} ${payout.currency}).`,
        metadata: { payoutId, turnId: payout.turn_id, amount: Number(payout.amount) },
      });
      await notify(tx, env, {
        userId: payout.beneficiary_user_id,
        type: 'PAYOUT_CONFIRMED',
        title: 'Versement confirmé',
        message: `Ta cagnotte de ${Number(payout.amount).toLocaleString('fr-FR')} ${payout.currency} pour « ${group?.name ?? 'ton groupe'} » a été versée.`,
        titleEn: 'Payout confirmed',
        messageEn: `Your payout of ${Number(payout.amount).toLocaleString('en-US')} ${payout.currency} for “${group?.name ?? 'your group'}” has been paid out.`,
        data: { payoutId, groupId: payout.group_id, turnId: payout.turn_id },
        dedupeKey: `payout:${payoutId}:succeeded`,
      });
      await writeAudit(tx, {
        actorId: payout.beneficiary_user_id,
        action: 'PAYOUT_CONFIRMED',
        entityType: 'payout',
        entityId: payoutId,
        newValue: { status: 'SUCCEEDED', amount: Number(payout.amount), providerReference: outcome.providerReference ?? null },
      });
      return { payoutId, changed: true, status: 'SUCCEEDED' };
    }

    // FAILED / EXPIRED: keep the payout row for retry and history.
    await tx.query(
      `UPDATE payouts SET status = $2, provider_status = COALESCE($3, provider_status),
         failure_reason = $4, updated_at = now()
       WHERE id = $1 AND status <> 'SUCCEEDED'`,
      [payoutId, outcome.status, outcome.providerStatus ?? null, outcome.failureReason ?? 'PAYOUT_FAILED'],
    );
    await tx.query(`UPDATE turns SET status = 'CONTRIBUTIONS_COMPLETE', updated_at = now() WHERE id = $1 AND status <> 'PAID'`, [
      payout.turn_id,
    ]);
    await notify(tx, env, {
      userId: payout.beneficiary_user_id,
      type: 'PAYOUT_FAILED',
      title: 'Versement échoué',
      message: 'Ton versement n’a pas abouti. Vérifie ton numéro de réception puis réessaie.',
      titleEn: 'Payout failed',
      messageEn: 'Your payout did not go through. Check your receiving number and try again.',
      data: { payoutId, groupId: payout.group_id },
      dedupeKey: `payout:${payoutId}:failed:${outcome.providerStatus ?? outcome.status}`,
    });
    await writeAudit(tx, {
      actorId: payout.beneficiary_user_id,
      action: 'PAYOUT_FAILED',
      entityType: 'payout',
      entityId: payoutId,
      newValue: { status: outcome.status, failureReason: outcome.failureReason ?? null },
    });
    return { payoutId, changed: true, status: outcome.status };
  });
}

/** Ask the provider for the payout status (never trusts local state alone). */
export async function verifyPayout(deps: AppDeps, userId: string, payoutId: string) {
  const { db, paymentProvider } = deps;
  const payout = await queryOne<PayoutRow>(db, 'SELECT * FROM payouts WHERE id = $1', [payoutId]);
  if (!payout) throw notFound('PAYOUT_NOT_FOUND', 'Versement introuvable.');
  if (payout.beneficiary_user_id !== userId) throw forbidden('NOT_BENEFICIARY', 'Ce versement ne t’appartient pas.');
  if (payout.status === 'SUCCEEDED') return { payout: await getPayoutDetail(db, payoutId), checked: false };
  if (!['PENDING', 'INITIATED'].includes(payout.status)) {
    return { payout: await getPayoutDetail(db, payoutId), checked: false };
  }
  let result;
  try {
    result = await paymentProvider.getTransactionStatus(payout.internal_reference);
  } catch (error) {
    logger.error('payout_verify_failed', { payoutId, error: error instanceof Error ? error.message : String(error) });
    throw badGateway('PAYMENT_PROVIDER_UNAVAILABLE', 'Impossible de vérifier le statut pour le moment. Réessaie dans un instant.');
  }
  await applyPayoutOutcome(db, deps.env, payoutId, {
    status: result.status,
    providerStatus: result.providerStatus,
    providerReference: result.providerReference,
    failureReason: result.failureReason,
  });
  return { payout: await getPayoutDetail(db, payoutId), checked: true };
}

export { badRequest };

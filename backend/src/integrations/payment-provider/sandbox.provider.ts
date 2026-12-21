import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Env } from '../../config/env';
import { AppError, unauthorized } from '../../shared/errors';
import { reference as makeReference } from '../../shared/ids';
import type { Operator } from '../../shared/phone';
import type {
  CollectionInput,
  FeeQuote,
  PayoutInput,
  PaymentProvider,
  ProviderStatus,
  ProviderTransactionResult,
  VerifiedWebhook,
} from './types';

const STATUS_MAP: Record<string, ProviderStatus> = {
  PENDING: 'PENDING',
  SUCCESS: 'SUCCEEDED',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
};

/**
 * Sandbox provider used for development and automated tests.
 * It NEVER touches real money and is refused in production.
 *
 * Flow:
 *  - initiateCollection / initiatePayout returns PENDING with a sandbox reference.
 *  - The provider outcome is delivered by a signed webhook to
 *    POST /api/v1/payments/webhooks/sandbox:
 *      headers: x-provider-signature = hex(HMAC_SHA256(secret, rawBody))
 *      body: { "eventId", "reference", "status": "SUCCESS"|"FAILED"|"EXPIRED"|"PENDING" }
 *  - getTransactionStatus reads the outcome received for that reference.
 */
export class SandboxPaymentProvider implements PaymentProvider {
  readonly name = 'sandbox';
  readonly mode = 'sandbox' as const;

  /** Outcome by internal reference (in-memory: sandbox only). */
  private readonly outcomes = new Map<string, { status: ProviderStatus; providerStatus: string }>();

  constructor(private readonly env: Env) {}

  supportsOperator(_operator: Operator): boolean {
    return true;
  }

  quoteCollectionFee(input: { amount: number }): FeeQuote {
    // Contractual tariff configured by env. Defaults to 0: never invent fees.
    const providerFee = this.env.providerFeeFlat + Math.floor((input.amount * this.env.providerFeeBps) / 10000);
    return { providerFee };
  }

  quotePayoutFee(input: { amount: number }): FeeQuote {
    const providerFee = this.env.providerFeeFlat + Math.floor((input.amount * this.env.providerFeeBps) / 10000);
    return { providerFee };
  }

  async initiateCollection(input: CollectionInput): Promise<ProviderTransactionResult> {
    const providerReference = makeReference('SBXCOL');
    this.outcomes.set(input.reference, { status: 'PENDING', providerStatus: 'PENDING' });
    return { providerReference, status: 'PENDING', providerStatus: 'PENDING' };
  }

  async getTransactionStatus(reference: string): Promise<ProviderTransactionResult> {
    const outcome = this.outcomes.get(reference);
    return {
      providerReference: null,
      status: outcome?.status ?? 'PENDING',
      providerStatus: outcome?.providerStatus ?? 'PENDING',
    };
  }

  async initiatePayout(input: PayoutInput): Promise<ProviderTransactionResult> {
    const providerReference = makeReference('SBXOUT');
    this.outcomes.set(input.reference, { status: 'PENDING', providerStatus: 'PENDING' });
    return { providerReference, status: 'PENDING', providerStatus: 'PENDING' };
  }

  verifyWebhook(
    headers: Record<string, string | string[] | undefined>,
    rawBody: Buffer | string,
  ): VerifiedWebhook {
    const signatureHeader = headers['x-provider-signature'];
    const signature = Array.isArray(signatureHeader) ? signatureHeader[0] : signatureHeader;
    if (!signature) throw unauthorized('WEBHOOK_SIGNATURE_MISSING', 'Signature de webhook absente.');

    const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
    const expected = createHmac('sha256', this.env.sandboxWebhookSecret).update(raw).digest('hex');
    const given = signature.trim().toLowerCase();
    const ok =
      given.length === expected.length && timingSafeEqual(Buffer.from(given, 'utf8'), Buffer.from(expected, 'utf8'));
    if (!ok) throw unauthorized('WEBHOOK_INVALID_SIGNATURE', 'Signature de webhook invalide.');

    let body: { eventId?: string; reference?: string; status?: string; type?: string; failureReason?: string };
    try {
      body = JSON.parse(raw.toString('utf8'));
    } catch {
      throw new AppError(400, 'WEBHOOK_INVALID_PAYLOAD', 'Corps de webhook invalide.');
    }
    if (!body.eventId || !body.reference || !body.status) {
      throw new AppError(400, 'WEBHOOK_INVALID_PAYLOAD', 'Champs eventId, reference et status requis.');
    }
    const mapped = STATUS_MAP[String(body.status).toUpperCase()];
    if (!mapped) {
      throw new AppError(400, 'WEBHOOK_INVALID_STATUS', `Statut inconnu: ${body.status}`);
    }
    this.outcomes.set(body.reference, { status: mapped, providerStatus: String(body.status).toUpperCase() });
    return {
      eventId: String(body.eventId),
      eventType: body.type || 'transaction.updated',
      reference: String(body.reference),
      status: mapped,
      providerStatus: String(body.status).toUpperCase(),
      failureReason: body.failureReason,
    };
  }
}

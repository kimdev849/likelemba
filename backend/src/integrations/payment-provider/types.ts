import type { Operator } from '../../shared/phone';

export type ProviderStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED';

export type ProviderTransactionResult = {
  providerReference: string | null;
  status: ProviderStatus;
  providerStatus: string;
  failureReason?: string;
};

export type CollectionInput = {
  reference: string;
  amount: number;
  currency: string;
  operator: Operator;
  phone: string;
  description?: string;
};

export type PayoutInput = {
  reference: string;
  amount: number;
  currency: string;
  operator: Operator;
  phone: string;
  description?: string;
};

export type FeeQuote = {
  providerFee: number;
};

export type VerifiedWebhook = {
  eventId: string;
  eventType: string;
  reference: string;
  status: ProviderStatus;
  providerStatus: string;
  failureReason?: string;
};

/**
 * Abstraction of a Mobile Money provider.
 * MTN MoMo and Airtel Money adapters will implement this interface once the
 * contracts and API credentials are available. Business code never depends on
 * a specific provider.
 */
export interface PaymentProvider {
  readonly name: string;
  readonly mode: 'sandbox' | 'live';
  supportsOperator(operator: Operator): boolean;
  quoteCollectionFee(input: { amount: number; operator: Operator }): FeeQuote;
  quotePayoutFee(input: { amount: number; operator: Operator }): FeeQuote;
  initiateCollection(input: CollectionInput): Promise<ProviderTransactionResult>;
  getTransactionStatus(reference: string): Promise<ProviderTransactionResult>;
  initiatePayout(input: PayoutInput): Promise<ProviderTransactionResult>;
  verifyWebhook(headers: Record<string, string | string[] | undefined>, rawBody: Buffer | string): VerifiedWebhook;
}

import type { Env } from '../../config/env';
import { SandboxPaymentProvider } from './sandbox.provider';
import type { PaymentProvider } from './types';

export type { PaymentProvider } from './types';

/**
 * Build the configured payment provider.
 * Real providers (MTN MoMo, Airtel Money) are intentionally NOT simulated here:
 * they will be implemented once contractual API access is available.
 */
export function createPaymentProvider(env: Env): PaymentProvider {
  const name = env.paymentProvider.trim().toLowerCase();
  if (name === 'sandbox') {
    if (env.isProduction) {
      throw new Error('The sandbox payment provider is refused in production.');
    }
    return new SandboxPaymentProvider(env);
  }
  if (name === 'mtn' || name === 'airtel' || name === 'mtn_momo' || name === 'airtel_money') {
    throw new Error(
      `Payment provider "${env.paymentProvider}" is not implemented yet: API access and contracts are required. ` +
        'Use PAYMENT_PROVIDER=sandbox until then.',
    );
  }
  throw new Error(`Unknown PAYMENT_PROVIDER "${env.paymentProvider}".`);
}

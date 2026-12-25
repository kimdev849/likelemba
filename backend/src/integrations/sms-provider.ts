import type { Env } from '../config/env';
import { logger } from '../shared/logger';

export type OtpSmsMessage = {
  phone: string;
  code: string;
  purpose: string;
  expiresInSeconds: number;
};

export type SmsProvider = {
  name: string;
  sendOtp(message: OtpSmsMessage): Promise<void>;
};

/**
 * Test provider: no SMS is sent. In non-production the backend also returns
 * the code in the API response when OTP_DEV_RETURN_CODE=true.
 */
const consoleProvider: SmsProvider = {
  name: 'console',
  async sendOtp(message) {
    logger.info('otp_sms_simulated', {
      phone: message.phone,
      purpose: message.purpose,
      expiresInSeconds: message.expiresInSeconds,
      provider: 'console',
    });
  },
};

/**
 * Resolve the SMS provider from configuration.
 * To plug a real gateway later: add its branch here and implement sendOtp().
 * A real provider must never require the dev code to be returned by the API.
 */
export function createSmsProvider(env: Env): SmsProvider {
  if (env.smsProvider === 'console') return consoleProvider;
  throw new Error(
    `SMS_PROVIDER="${env.smsProvider}" is not implemented yet. Use "console" for tests or add the provider in src/integrations/sms-provider.ts.`,
  );
}

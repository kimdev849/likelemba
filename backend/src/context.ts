import type { Env } from './config/env';
import type { Db } from './database/driver';
import type { PaymentProvider } from './integrations/payment-provider';

export type AppDeps = {
  db: Db;
  env: Env;
  paymentProvider: PaymentProvider;
};

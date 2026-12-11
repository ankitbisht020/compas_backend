import type { Logger } from 'pino';
import type { Config } from './config.ts';
import type { Db } from './db/client.ts';
import type { PaymentProvider } from './services/payments.ts';
import type { SmsProvider } from './services/sms.ts';

/** Everything a request handler needs, created once at startup (and per test). */
export type AppContext = {
  config: Config;
  db: Db;
  log: Logger;
  sms: SmsProvider;
  payments: PaymentProvider;
};

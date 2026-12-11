import { randomBytes } from 'node:crypto';
import type { PaymentMethod } from '../db/schema.ts';

export type VerifyResult =
  | { ok: true; paymentId: string; method: PaymentMethod }
  | { ok: false; reason: string };

/**
 * What a payment gateway must do for Compass. Amounts are whole rupees; a Razorpay
 * implementation converts to paise and verifies the checkout signature in `verify`.
 */
export interface PaymentProvider {
  readonly name: string;
  createOrder(input: { amount: number; receipt: string }): Promise<{ orderId: string }>;
  /** Checks what the app's checkout returned. `payload` is provider-specific. */
  verify(input: { orderId: string; amount: number; payload: unknown }): Promise<VerifyResult>;
  refund(input: { paymentId: string; amount: number }): Promise<{ refundId: string }>;
}

const id = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;

/**
 * Development provider: every payment succeeds unless the app sends `{ "fail": true }`.
 * The app may send `{ "method": "Card" }` to choose how the payment shows on receipts.
 */
export function mockPayments(): PaymentProvider {
  return {
    name: 'mock',
    async createOrder() {
      return { orderId: id('order_mock') };
    },
    async verify({ payload }) {
      const body = (payload ?? {}) as { fail?: unknown; method?: unknown };
      if (body.fail === true) return { ok: false, reason: 'Declined by the mock gateway.' };
      const method: PaymentMethod =
        body.method === 'Card' || body.method === 'Netbanking' ? body.method : 'UPI';
      return { ok: true, paymentId: id('pay_mock'), method };
    },
    async refund() {
      return { refundId: id('rfnd_mock') };
    },
  };
}

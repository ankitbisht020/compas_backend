/**
 * What an organiser receives from a booking, from the Organisers designs:
 * - Compass commission 12% of the price (0% during the launch offer), plus 18% GST on it
 * - Payment gateway 2% of the price, plus 18% GST on it
 * - GST TCS 0.5% and income-tax TDS 0.1%, both on the price before GST (claimable back)
 * Paid out 25% five days before departure and 75% two days after the trip ends.
 *
 * Example: one ₹7,999 seat → 960 + 173 + 189 + 46 in deductions → ₹6,631, paid ₹1,658 + ₹4,973.
 */
import { addDaysIso, GST_RATE } from './pricing.ts';

export const COMMISSION_RATE = 0.12;
export const GST_ON_FEES_RATE = 0.18;
export const GATEWAY_RATE = 0.02;
export const TCS_RATE = 0.005;
export const TDS_RATE = 0.001;

export const PAYOUT_BEFORE_SHARE = 0.25;
export const PAYOUT_BEFORE_DAYS = 5;
export const PAYOUT_AFTER_DAYS = 2;
/** Months of 0% commission for organisers who sign up during the launch offer. */
export const LAUNCH_OFFER_MONTHS = 3;

export type SeatPayout = {
  price: number;
  commissionRate: number;
  commission: number;
  commissionGst: number;
  gateway: number;
  /** GST TCS and TDS together. */
  taxesWithheld: number;
  /** What the organiser receives for the seat. */
  net: number;
  beforeTrip: number;
  afterTrip: number;
};

export function seatPayout(price: number, commissionRate = COMMISSION_RATE): SeatPayout {
  const commission = Math.round(price * commissionRate);
  const commissionGst = Math.round(commission * GST_ON_FEES_RATE);
  const gateway = Math.round(price * GATEWAY_RATE * (1 + GST_ON_FEES_RATE));
  const taxesWithheld = Math.round((price / (1 + GST_RATE)) * (TCS_RATE + TDS_RATE));
  const net = price - commission - commissionGst - gateway - taxesWithheld;
  const beforeTrip = Math.round(net * PAYOUT_BEFORE_SHARE);
  return { price, commissionRate, commission, commissionGst, gateway, taxesWithheld, net, beforeTrip, afterTrip: net - beforeTrip };
}

/** Commission for a departure: none while the organiser's launch offer covers its start date. */
export function commissionRateFor(startIso: string, commissionFreeUntil: string | null) {
  return commissionFreeUntil && startIso < commissionFreeUntil ? 0 : COMMISSION_RATE;
}

/** The two payout dates for a departure. */
export function payoutDates(startIso: string, days: number) {
  return {
    before: addDaysIso(startIso, -PAYOUT_BEFORE_DAYS),
    after: addDaysIso(addDaysIso(startIso, days - 1), PAYOUT_AFTER_DAYS),
  };
}

/** "2026-12-11" + 3 months → "2027-03-11" (end-of-month dates roll back to the last day). */
export function addMonthsIso(iso: string, months: number) {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

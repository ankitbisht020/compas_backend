/**
 * Booking money rules from the Traveller app designs (same rules as the mobile app's
 * src/lib/pricing.ts; these work on "YYYY-MM-DD" strings so time zones can't shift a day):
 * - Pay 30% now (rounded to ₹100 per seat) to hold seats, balance due 7 days before departure.
 * - Prices include 5% GST.
 * - Refund tiers: 90% until 30 days out, 70% until 15 days out, 25% until 7 days out, then 0%.
 *   The tier is applied to the amount paid so far. If the organiser cancels, 100% back.
 */

export const DEPOSIT_RATE = 0.3;
export const GST_RATE = 0.05;
export const BALANCE_DAYS_BEFORE = 7;
/** Seats are held this long on the Review and pay screen. */
export const HOLD_SECONDS = 10 * 60;
export const MAX_SEATS_PER_BOOKING = 10;

export type PayMode = 'deposit' | 'full';

/** "2026-12-18" + 3 days → "2026-12-21". */
export function addDaysIso(iso: string, days: number) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function depositPerSeat(price: number) {
  return Math.round((price * DEPOSIT_RATE) / 100) * 100;
}

export function gstIncluded(total: number) {
  return Math.round((total * GST_RATE) / (1 + GST_RATE));
}

export function balanceDueDate(departureIso: string) {
  return addDaysIso(departureIso, -BALANCE_DAYS_BEFORE);
}

/** Paying a deposit only makes sense while the balance isn't due yet. */
export function depositAllowed(departureIso: string, todayIso: string) {
  return todayIso < balanceDueDate(departureIso);
}

export type RefundTier = {
  percent: number;
  /** Last day this tier applies (inclusive); null for the final 0% tier. */
  until: string | null;
};

/** Refund for cancelling at least `daysBefore` days before departure; later than the last step, nothing. */
export const REFUND_SCHEDULE = [
  { percent: 90, daysBefore: 30 },
  { percent: 70, daysBefore: 15 },
  { percent: 25, daysBefore: BALANCE_DAYS_BEFORE },
] as const;

export function refundTiers(departureIso: string): RefundTier[] {
  return [
    ...REFUND_SCHEDULE.map((step) => ({ percent: step.percent, until: addDaysIso(departureIso, -step.daysBefore) })),
    { percent: 0, until: null },
  ];
}

/** The tier that applies if the traveller cancels on `todayIso`. */
export function refundTierOn(departureIso: string, todayIso: string): RefundTier {
  const tiers = refundTiers(departureIso);
  return tiers.find((tier) => tier.until !== null && todayIso <= tier.until) ?? tiers[tiers.length - 1]!;
}

/** First day with no refund. */
export function noRefundFrom(departureIso: string) {
  return addDaysIso(balanceDueDate(departureIso), 1);
}

export function refundAmount(paid: number, percent: number) {
  return Math.round((paid * percent) / 100);
}

export function quote(price: number, seats: number, mode: PayMode) {
  const total = price * seats;
  const deposit = depositPerSeat(price) * seats;
  const payNow = mode === 'deposit' ? deposit : total;
  return { total, deposit, payNow, balance: total - payNow, gst: gstIncluded(total) };
}

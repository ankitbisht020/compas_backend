import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  balanceDueDate,
  depositAllowed,
  depositPerSeat,
  noRefundFrom,
  quote,
  refundTierOn,
} from '../src/domain/pricing.ts';

describe('pricing', () => {
  it('rounds the 30% deposit to ₹100 per seat', () => {
    expect(depositPerSeat(7999)).toBe(2400);
    expect(depositPerSeat(9499)).toBe(2800);
  });

  it('matches the Review and pay design for 2 × ₹7,999', () => {
    expect(quote(7999, 2, 'deposit')).toEqual({ total: 15998, deposit: 4800, payNow: 4800, balance: 11198, gst: 762 });
    expect(quote(7999, 2, 'full').balance).toBe(0);
  });

  it('crosses month and year boundaries', () => {
    expect(addDaysIso('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysIso('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('dates the balance 7 days before departure and stops refunds the day after', () => {
    expect(balanceDueDate('2026-12-18')).toBe('2026-12-11');
    expect(noRefundFrom('2026-12-18')).toBe('2026-12-12');
  });

  it('applies refund tiers inclusive of their last day', () => {
    const start = '2027-01-30';
    expect(refundTierOn(start, '2026-12-31').percent).toBe(90); // start − 30
    expect(refundTierOn(start, '2027-01-01').percent).toBe(70);
    expect(refundTierOn(start, '2027-01-15').percent).toBe(70); // start − 15
    expect(refundTierOn(start, '2027-01-16').percent).toBe(25);
    expect(refundTierOn(start, '2027-01-23').percent).toBe(25); // start − 7
    expect(refundTierOn(start, '2027-01-24').percent).toBe(0);
  });

  it('only allows a deposit before the balance is due', () => {
    expect(depositAllowed('2026-12-18', '2026-12-10')).toBe(true);
    expect(depositAllowed('2026-12-18', '2026-12-11')).toBe(false);
  });
});

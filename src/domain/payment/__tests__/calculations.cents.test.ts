import { editablePaymentCap, overpaidAmount, remainingBalance, sumAmounts, summarizeInvoicePayments, sumPayments } from '../calculations';

/**
 * Payment arithmetic is done in whole cents, like invoice totals (P5), so it can never drift from them by a
 * floating-point cent — however many payments there are.
 */
describe('payment calculations in whole cents', () => {
  it('adds many small payments exactly: 1,000 × $0.10 = $100.00', () => {
    expect(sumPayments(Array.from({ length: 1000 }, () => ({ amount: 0.1 })))).toBe(100);
  });

  it('adds amounts whose float sum drifts: $0.10 + $0.20 + $0.30 = $0.60', () => {
    expect(0.1 + 0.2 + 0.3).not.toBe(0.6); // the drift the cents arithmetic avoids
    expect(sumPayments([{ amount: 0.1 }, { amount: 0.2 }, { amount: 0.3 }])).toBe(0.6);
  });

  it('subtracts exactly: $4,105.62 − $2,052.81 = $2,052.81', () => {
    expect(remainingBalance(4105.62, 2052.81)).toBe(2052.81);
  });

  it('is exactly 0 for a fully paid invoice paid in parts', () => {
    expect(remainingBalance(0.3, sumPayments([{ amount: 0.1 }, { amount: 0.2 }]))).toBe(0);
    expect(overpaidAmount(0.3, sumPayments([{ amount: 0.1 }, { amount: 0.2 }]))).toBe(0);
  });

  it('works at the money limit', () => {
    expect(sumPayments([{ amount: 9_999_999_999.99 }, { amount: 0.01 }])).toBe(10_000_000_000);
    expect(remainingBalance(9_999_999_999.99, 0.01)).toBe(9_999_999_999.98);
    expect(overpaidAmount(1, 9_999_999_999.99)).toBe(9_999_999_998.99);
  });

  it('caps an edited payment at the total minus the other payments, exactly', () => {
    const summary = summarizeInvoicePayments(1, [{ amount: 0.1 }, { amount: 0.2 }]);
    expect(editablePaymentCap(summary, 0.2)).toBe(0.9);
  });

  it('sumAmounts adds totals across invoices in cents (Dashboard, Customer balances)', () => {
    expect(sumAmounts([1520.88, 78.75, 0.01, 0.02])).toBe(1599.66);
    expect(sumAmounts([])).toBe(0);
  });

  it('keeps a non-finite amount visible instead of throwing', () => {
    expect(Number.isNaN(sumPayments([{ amount: Number.NaN }]))).toBe(true);
    expect(remainingBalance(Number.POSITIVE_INFINITY, 1)).toBe(Number.POSITIVE_INFINITY);
  });
});

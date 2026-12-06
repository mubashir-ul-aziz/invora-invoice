import { summarizeActivity } from '../activity';
import type { CustomerActivityEntry } from '../types';

const invoice = (id: string, amount: number, amountPaid: number, status: string): CustomerActivityEntry => ({
  id,
  type: 'invoice',
  date: '2026-06-01',
  title: `Invoice ${id}`,
  amount,
  amountPaid,
  status,
});
const payment = (id: string, amount: number): CustomerActivityEntry => ({
  id,
  type: 'payment',
  date: '2026-06-02',
  title: `Payment ${id}`,
  amount,
  status: 'Cash',
});

describe('summarizeActivity uses each invoice’s own remaining balance (M-13)', () => {
  it('counts only the unpaid part of an overdue invoice, like the Dashboard', () => {
    const summary = summarizeActivity([invoice('A', 650, 150, 'overdue'), payment('p1', 150)]);
    expect(summary.overdueAmount).toBe(500);
    expect(summary.outstanding).toBe(500);
  });

  it('never lets an overpayment on one invoice cancel a balance on another', () => {
    const summary = summarizeActivity([
      invoice('A', 100, 0, 'unpaid'),
      invoice('B', 100, 150, 'paid'),
      payment('p1', 150),
    ]);
    // Old formula: 200 billed − 150 paid = 50. Invoice A still owes its full 100.
    expect(summary.outstanding).toBe(100);
    expect(summary.totalBilled).toBe(200);
    expect(summary.totalPaid).toBe(150);
  });

  it('falls back to whole-invoice amounts for entries without a per-invoice paid amount', () => {
    const legacy: CustomerActivityEntry = { ...invoice('A', 300, 0, 'overdue'), amountPaid: undefined };
    const summary = summarizeActivity([legacy, payment('p1', 100)]);
    expect(summary.overdueAmount).toBe(300);
    expect(summary.outstanding).toBe(200);
  });
});

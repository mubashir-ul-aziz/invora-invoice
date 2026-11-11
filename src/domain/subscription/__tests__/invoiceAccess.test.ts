import {
  InvoiceLimitError,
  computeInvoiceUsage,
  decideInvoiceCreation,
  getUsagePeriod,
  mergeUsageCount,
  nextUsageLedger,
} from '../invoiceAccess';

describe('getUsagePeriod', () => {
  it('is the local calendar month containing "now"', () => {
    const now = new Date(2026, 8, 22, 15, 30).getTime();
    const period = getUsagePeriod(now);
    expect(period.key).toBe('2026-09');
    expect(period.startMs).toBe(new Date(2026, 8, 1).getTime());
    expect(period.endMs).toBe(new Date(2026, 9, 1).getTime());
  });

  it('rolls over at the start of the next month and across the year boundary', () => {
    expect(getUsagePeriod(new Date(2026, 11, 31, 23, 59).getTime()).key).toBe('2026-12');
    const jan = getUsagePeriod(new Date(2027, 0, 1, 0, 0).getTime());
    expect(jan.key).toBe('2027-01');
    expect(jan.startMs).toBe(new Date(2027, 0, 1).getTime());
  });
});

describe('invoice limits per plan', () => {
  const period = getUsagePeriod(new Date(2026, 8, 10).getTime());

  it.each([
    ['free', 8],
    ['starter', 15],
    ['business', 40],
    ['pro', 100],
  ] as const)('%s allows up to %i invoices and blocks the next', (plan, limit) => {
    expect(decideInvoiceCreation(computeInvoiceUsage(plan, limit - 1, period)).allowed).toBe(true);
    const blocked = decideInvoiceCreation(computeInvoiceUsage(plan, limit, period));
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.reason).toBe('limit_reached');
      expect(blocked.usage.remaining).toBe(0);
    }
  });

  it('never blocks Unlimited', () => {
    const usage = computeInvoiceUsage('unlimited', 100_000, period);
    expect(usage.limit).toBeNull();
    expect(usage.remaining).toBeNull();
    expect(decideInvoiceCreation(usage).allowed).toBe(true);
  });

  it('exposes when the counter resets', () => {
    expect(computeInvoiceUsage('free', 1, period).resetsAt).toBe(new Date(2026, 9, 1).getTime());
  });

  it('carries the count in a typed error for the upgrade flow', () => {
    const error = new InvoiceLimitError(computeInvoiceUsage('free', 8, period));
    expect(error).toBeInstanceOf(Error);
    expect(error.usage.used).toBe(8);
    expect(error.message).toContain('8 of 8');
  });
});

describe('usage ledger (delete-to-reclaim protection)', () => {
  const period = getUsagePeriod(new Date(2026, 8, 10).getTime());

  it('counts the larger of rows and ledger, so deleting an invoice does not reclaim a slot', () => {
    const ledger = { periodKey: period.key, count: 5 };
    expect(mergeUsageCount(3, ledger, period)).toBe(5);
    expect(mergeUsageCount(6, ledger, period)).toBe(6);
  });

  it("ignores last month's ledger", () => {
    expect(mergeUsageCount(2, { periodKey: '2026-08', count: 9 }, period)).toBe(2);
  });

  it('advances by one per creation and restarts on a new month', () => {
    // rows passed in already include the invoice that was just created
    expect(nextUsageLedger(null, period, 1)).toEqual({ periodKey: '2026-09', count: 1 });
    expect(nextUsageLedger({ periodKey: '2026-09', count: 4 }, period, 5)).toEqual({
      periodKey: '2026-09',
      count: 5,
    });
    expect(nextUsageLedger({ periodKey: '2026-08', count: 9 }, period, 1)).toEqual({
      periodKey: '2026-09',
      count: 1,
    });
  });

  it('keeps counting creations even after deletions, and never lags the real rows', () => {
    // 5 created, one deleted (4 rows left), then a 6th created → 5 rows, but 6 creations.
    expect(nextUsageLedger({ periodKey: '2026-09', count: 5 }, period, 5)).toEqual({
      periodKey: '2026-09',
      count: 6,
    });
    // Invoices that predate the counter: 3 existing rows + 1 new.
    expect(nextUsageLedger(null, period, 4)).toEqual({ periodKey: '2026-09', count: 4 });
  });
});

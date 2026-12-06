import { classifyBalanceStatus, filterActivity, sortActivityChronological, summarizeActivity } from '../activity';
import { EMPTY_CUSTOMER_BALANCE_SUMMARY, type CustomerActivityEntry, type CustomerBalanceSummary } from '../types';

function invoice(overrides: Partial<CustomerActivityEntry>): CustomerActivityEntry {
  return {
    id: 'inv1',
    type: 'invoice',
    date: '2026-01-01T00:00:00.000Z',
    title: 'Invoice INV-1',
    amount: 100,
    status: 'unpaid',
    ...overrides,
  };
}

function payment(overrides: Partial<CustomerActivityEntry>): CustomerActivityEntry {
  return {
    id: 'pay1',
    type: 'payment',
    date: '2026-01-02T00:00:00.000Z',
    title: 'Payment via Cash',
    amount: 40,
    status: 'cash',
    ...overrides,
  };
}

describe('summarizeActivity', () => {
  it('returns the empty summary for no entries', () => {
    expect(summarizeActivity([])).toEqual(EMPTY_CUSTOMER_BALANCE_SUMMARY);
  });

  it('sums invoices into totalBilled and invoiceCount', () => {
    const entries = [invoice({ id: 'i1', amount: 100 }), invoice({ id: 'i2', amount: 50 })];
    const summary = summarizeActivity(entries);
    expect(summary.totalBilled).toBe(150);
    expect(summary.invoiceCount).toBe(2);
  });

  it('sums payments into totalPaid', () => {
    const entries = [invoice({ amount: 100 }), payment({ amount: 30 }), payment({ id: 'p2', amount: 20 })];
    const summary = summarizeActivity(entries);
    expect(summary.totalPaid).toBe(50);
  });

  it('computes outstanding as billed minus paid, floored at 0', () => {
    const entries = [invoice({ amount: 100 }), payment({ amount: 30 })];
    expect(summarizeActivity(entries).outstanding).toBe(70);

    const overpaid = [invoice({ amount: 100 }), payment({ amount: 150 })];
    expect(summarizeActivity(overpaid).outstanding).toBe(0);
  });

  it('sums only overdue-status invoices into overdueAmount', () => {
    const entries = [
      invoice({ id: 'i1', amount: 100, status: 'overdue' }),
      invoice({ id: 'i2', amount: 50, status: 'unpaid' }),
    ];
    expect(summarizeActivity(entries).overdueAmount).toBe(100);
  });
});

describe('summarizeActivity — mixed currencies (C-01)', () => {
  const usdInvoice = invoice({ id: 'u1', amount: 51.39, currency: 'USD', status: 'overdue' });
  const eurInvoice = invoice({ id: 'e1', amount: 91, currency: 'EUR' });
  const usdPayment = payment({ id: 'pu', amount: 10, currency: 'USD' });
  const eurPayment = payment({ id: 'pe', amount: 20, currency: 'EUR' });
  const entries = [usdInvoice, eurInvoice, usdPayment, eurPayment];

  it('never adds amounts in different currencies together', () => {
    const summary = summarizeActivity(entries, { currency: 'EUR' });
    expect(summary).toMatchObject({
      totalBilled: 91,
      totalPaid: 20,
      outstanding: 71,
      overdueAmount: 0,
      invoiceCount: 1,
      otherCurrencyCount: 1,
    });
  });

  it('totals the other currency when that is the display currency', () => {
    expect(summarizeActivity(entries, { currency: 'usd' })).toMatchObject({
      totalBilled: 51.39,
      totalPaid: 10,
      overdueAmount: 51.39,
      invoiceCount: 1,
      otherCurrencyCount: 1,
    });
  });

  it('counts legacy rows with no currency as the display currency', () => {
    const legacy = invoice({ id: 'l1', amount: 5, currency: null });
    expect(summarizeActivity([legacy, eurInvoice], { currency: 'EUR' })).toMatchObject({
      totalBilled: 96,
      otherCurrencyCount: 0,
    });
  });

  it('does not count a cancelled other-currency invoice as left out', () => {
    const cancelled = invoice({ id: 'c1', currency: 'USD', excludedFromBalance: true });
    expect(summarizeActivity([cancelled, eurInvoice], { currency: 'EUR' }).otherCurrencyCount).toBe(0);
  });
});

describe('sortActivityChronological', () => {
  it('orders entries newest first without mutating the input', () => {
    const older = invoice({ id: 'old', date: '2026-01-01T00:00:00.000Z' });
    const newer = payment({ id: 'new', date: '2026-02-01T00:00:00.000Z' });
    const input = [older, newer];

    const sorted = sortActivityChronological(input);
    expect(sorted.map((e) => e.id)).toEqual(['new', 'old']);
    expect(input.map((e) => e.id)).toEqual(['old', 'new']);
  });
});

describe('filterActivity', () => {
  const entries = [invoice({ id: 'i1' }), payment({ id: 'p1' })];

  it('returns everything for "all"', () => {
    expect(filterActivity(entries, { type: 'all' })).toHaveLength(2);
  });

  it('filters to just invoices', () => {
    const result = filterActivity(entries, { type: 'invoice' });
    expect(result.map((e) => e.id)).toEqual(['i1']);
  });

  it('filters to just payments', () => {
    const result = filterActivity(entries, { type: 'payment' });
    expect(result.map((e) => e.id)).toEqual(['p1']);
  });
});

describe('classifyBalanceStatus', () => {
  function summary(overrides: Partial<CustomerBalanceSummary>): CustomerBalanceSummary {
    return { ...EMPTY_CUSTOMER_BALANCE_SUMMARY, ...overrides };
  }

  it('is "settled" when nothing is outstanding', () => {
    expect(classifyBalanceStatus(summary({ outstanding: 0 }))).toBe('settled');
  });

  it('is "overdue" when part of the outstanding balance is overdue', () => {
    expect(classifyBalanceStatus(summary({ outstanding: 100, overdueAmount: 40 }))).toBe('overdue');
  });

  it('is "due" when outstanding but nothing is overdue yet', () => {
    expect(classifyBalanceStatus(summary({ outstanding: 100, overdueAmount: 0 }))).toBe('due');
  });
});

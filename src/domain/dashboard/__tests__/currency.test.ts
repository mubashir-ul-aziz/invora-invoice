import type { DashboardRepository } from '@/data/dashboard/DashboardRepository';
import { createDashboardStore } from '@/state/dashboardStore';

import { summarizeDashboard } from '../calculations';
import type { DashboardInvoiceEntry } from '../types';

function entry(overrides: Partial<DashboardInvoiceEntry> & { invoiceId: string }): DashboardInvoiceEntry {
  return {
    invoiceNumber: `INV-${overrides.invoiceId}`,
    customerName: 'Acme Co',
    issueDate: '2026-01-01',
    dueDate: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    grandTotal: 100,
    amountPaid: 0,
    ...overrides,
  };
}

/** Step 6: amounts in different currencies must never be added together into one dashboard figure. */
const MIXED = [
  entry({ invoiceId: '1', currency: 'USD', grandTotal: 1000, amountPaid: 400 }),
  entry({ invoiceId: '2', currency: 'EUR', grandTotal: 500, amountPaid: 100 }),
  entry({ invoiceId: '3', currency: 'usd ', grandTotal: 250.5, amountPaid: 0 }),
  // Saved before invoices had their own currency: shown (and so totalled) in the business currency.
  entry({ invoiceId: '4', currency: null, grandTotal: 49.5, amountPaid: 49.5 }),
  entry({ invoiceId: '5', currency: 'GBP', grandTotal: 75, amountPaid: 0, dueDate: '2025-12-01' }),
];

describe('dashboard totals never mix currencies', () => {
  it('totals only the business currency (plus legacy invoices with no currency)', () => {
    const summary = summarizeDashboard(MIXED, { currency: 'USD', today: '2026-01-10' });
    expect(summary.totalSales).toBe(1300); // 1000 + 250.50 + 49.50
    expect(summary.totalPaid).toBe(449.5); // 400 + 49.50
    expect(summary.totalOutstanding).toBe(850.5); // 600 + 250.50
    expect(summary.totalOverdue).toBe(0); // the overdue invoice is in GBP
    expect(summary.otherCurrencyCount).toBe(2);
    // Counts and the recent list still cover every invoice.
    expect(summary.invoiceCount).toBe(5);
    expect(summary.overdueCount).toBe(1);
    expect(summary.recentInvoices).toHaveLength(5);
  });

  it('totals EUR when the business currency is EUR', () => {
    const summary = summarizeDashboard(MIXED, { currency: 'EUR', today: '2026-01-10' });
    expect(summary.totalSales).toBe(549.5); // 500 + legacy 49.50
    expect(summary.totalOutstanding).toBe(400);
    expect(summary.otherCurrencyCount).toBe(3);
  });

  it('a single-currency business is unaffected', () => {
    const usdOnly = MIXED.filter((e) => e.currency !== 'EUR' && e.currency !== 'GBP');
    const summary = summarizeDashboard(usdOnly, { currency: 'USD' });
    expect(summary.totalSales).toBe(1300);
    expect(summary.otherCurrencyCount).toBe(0);
  });

  it('the store re-totals when the business currency becomes known or changes', async () => {
    const repository: DashboardRepository = { getInvoiceEntries: async () => MIXED };
    const store = createDashboardStore(repository);
    await store.getState().load();
    // Before the business profile is known there is nothing to compare against.
    expect(store.getState().summary.otherCurrencyCount).toBe(0);

    store.getState().setCurrency('USD');
    expect(store.getState().summary.totalSales).toBe(1300);
    expect(store.getState().summary.otherCurrencyCount).toBe(2);

    store.getState().setCurrency('EUR');
    expect(store.getState().summary.totalSales).toBe(549.5);

    await store.getState().load();
    expect(store.getState().summary.totalSales).toBe(549.5);
  });
});

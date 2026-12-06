import { summarizeDashboard } from '@/domain/dashboard/calculations';
import type { DashboardInvoiceEntry } from '@/domain/dashboard/types';

import { computeInvoiceStatus, INVOICE_STATUS_LABELS, INVOICE_STATUS_OPTIONS, isFreeTotal } from '../status';

const base = { amountPaid: 0, dueDate: '2020-01-01', cancelledAt: null, today: '2026-12-06' };

describe('Free invoices (M-12)', () => {
  it('a total of 0 or below is Free — never Overdue, Paid or Partial, even past its due date', () => {
    expect(computeInvoiceStatus({ ...base, grandTotal: 0 })).toBe('free');
    expect(computeInvoiceStatus({ ...base, grandTotal: -5 })).toBe('free');
    expect(computeInvoiceStatus({ ...base, grandTotal: 0, amountPaid: 10 })).toBe('free');
    expect(computeInvoiceStatus({ ...base, grandTotal: 0.01 })).toBe('overdue');
    expect(isFreeTotal(0)).toBe(true);
    expect(isFreeTotal(0.01)).toBe(false);
  });

  it('a cancelled invoice stays Cancelled whatever its total', () => {
    expect(computeInvoiceStatus({ ...base, grandTotal: 0, cancelledAt: '2026-11-10T00:00:00.000Z' })).toBe('cancelled');
  });

  it('has a label and a filter option', () => {
    expect(INVOICE_STATUS_LABELS.free).toBe('Free');
    expect(INVOICE_STATUS_OPTIONS.map((o) => o.value)).toContain('free');
  });

  it('counts as Free on the Dashboard, not pending or overdue, and adds nothing to outstanding or overdue', () => {
    const entry = (invoiceId: string, grandTotal: number): DashboardInvoiceEntry => ({
      invoiceId,
      invoiceNumber: `INV-${invoiceId}`,
      customerName: 'Acme Co',
      issueDate: '2026-01-01',
      dueDate: '2026-01-15',
      createdAt: '2026-01-01T00:00:00.000Z',
      grandTotal,
      amountPaid: 0,
    });
    const summary = summarizeDashboard([entry('1', 0), entry('2', 100)], { today: '2026-12-06' });
    expect(summary.freeCount).toBe(1);
    expect(summary.overdueCount).toBe(1);
    expect(summary.pendingCount).toBe(0);
    expect(summary.totalOutstanding).toBe(100);
    expect(summary.totalOverdue).toBe(100);
    expect(summary.recentInvoices.find((r) => r.invoiceId === '1')?.status).toBe('free');
  });
});

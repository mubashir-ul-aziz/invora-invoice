import { summarizeActivity } from '@/domain/customer/activity';
import type { CustomerActivityEntry } from '@/domain/customer/types';
import { summarizeDashboard } from '@/domain/dashboard/calculations';
import type { DashboardInvoiceEntry } from '@/domain/dashboard/types';
import { buildBackupPayload, serializeBackupPayload, validateBackupPayload } from '@/domain/backup/validation';
import { realisticBackupTables } from '@/domain/backup/testFixtures';
import { EMPTY_BACKUP_ASSETS } from '@/domain/backup/types';

import { invoiceMatchesFilter } from '../filtering';
import { computeInvoiceStatus, INVOICE_STATUS_LABELS, INVOICE_STATUS_OPTIONS, isInvoiceCancelled } from '../status';
import { EMPTY_INVOICE_FILTER, type Invoice } from '../types';

const TODAY = '2026-11-14';

/** Cancel/Void invoices — a cancelled invoice is kept but is never an active sale. */
describe('cancelled invoice status', () => {
  it('is "cancelled" whatever its balance or due date', () => {
    const base = { grandTotal: 100, today: TODAY, cancelledAt: '2026-11-10T09:00:00.000Z' };
    expect(computeInvoiceStatus({ ...base, amountPaid: 0, dueDate: '2026-01-01' })).toBe('cancelled'); // would be overdue
    expect(computeInvoiceStatus({ ...base, amountPaid: 100, dueDate: null })).toBe('cancelled'); // would be paid
    expect(computeInvoiceStatus({ ...base, amountPaid: 40, dueDate: '2099-01-01' })).toBe('cancelled'); // would be partial
  });

  it('active invoices are unaffected', () => {
    expect(computeInvoiceStatus({ grandTotal: 100, amountPaid: 0, dueDate: null, cancelledAt: null, today: TODAY })).toBe('unpaid');
  });

  it('has a label, a filter option and a helper', () => {
    expect(INVOICE_STATUS_LABELS.cancelled).toBe('Cancelled');
    expect(INVOICE_STATUS_OPTIONS.map((o) => o.value)).toContain('cancelled');
    expect(isInvoiceCancelled({ cancelledAt: '2026-11-10T09:00:00.000Z' })).toBe(true);
    expect(isInvoiceCancelled({ cancelledAt: null })).toBe(false);
    expect(isInvoiceCancelled({})).toBe(false);
  });

  it('the Cancelled filter matches only cancelled invoices', () => {
    const invoice = {
      id: 'i1',
      invoiceNumber: 'INV-1',
      customerId: 'c1',
      customerName: 'Acme',
      invoiceTypeId: 'general',
      issueDate: '2026-11-01',
      dueDate: '2026-11-05',
      notes: null,
      terms: null,
      items: [],
      createdAt: '',
      updatedAt: '',
    } as unknown as Invoice;
    const filter = { ...EMPTY_INVOICE_FILTER, status: 'cancelled' as const };
    expect(invoiceMatchesFilter({ ...invoice, cancelledAt: '2026-11-10T09:00:00.000Z' }, 0, filter)).toBe(true);
    expect(invoiceMatchesFilter(invoice, 0, filter)).toBe(false);
    // No items = a 0.00 total, which is Free (M-12) — never Overdue, even past its due date.
    expect(invoiceMatchesFilter(invoice, 0, { ...EMPTY_INVOICE_FILTER, status: 'free' })).toBe(true);
    expect(invoiceMatchesFilter(invoice, 0, { ...EMPTY_INVOICE_FILTER, status: 'overdue' })).toBe(false);
  });
});

describe('dashboard excludes cancelled invoices', () => {
  const entry = (id: string, grandTotal: number, amountPaid: number, extra: Partial<DashboardInvoiceEntry> = {}): DashboardInvoiceEntry => ({
    invoiceId: id,
    invoiceNumber: `INV-${id}`,
    customerName: 'Acme',
    issueDate: '2026-11-01',
    dueDate: '2026-11-05', // overdue on TODAY
    createdAt: '2026-11-01T00:00:00.000Z',
    grandTotal,
    amountPaid,
    ...extra,
  });

  it('from sales, collected, outstanding, overdue and counts — but still lists it as Cancelled', () => {
    const summary = summarizeDashboard(
      [entry('1', 100, 40), entry('2', 250, 50, { cancelledAt: '2026-11-10T09:00:00.000Z' })],
      { today: TODAY },
    );
    expect(summary).toMatchObject({
      totalSales: 100,
      totalPaid: 40,
      totalOutstanding: 60,
      totalOverdue: 60,
      invoiceCount: 1,
      overdueCount: 1,
      paidCount: 0,
      pendingCount: 0,
    });
    expect(summary.recentInvoices.find((r) => r.invoiceId === '2')?.status).toBe('cancelled');
  });
});

describe('customer balance excludes cancelled invoices and their payments', () => {
  it('keeps them in history but not in billed/paid/outstanding/overdue', () => {
    const entries: CustomerActivityEntry[] = [
      { id: 'i1', type: 'invoice', date: '2026-11-01', title: 'Invoice INV-1', amount: 100, status: 'overdue' },
      { id: 'i2', type: 'invoice', date: '2026-11-02', title: 'Invoice INV-2', amount: 500, status: 'cancelled', excludedFromBalance: true },
      { id: 'p1', type: 'payment', date: '2026-11-03', title: 'Payment for INV-1', amount: 30, status: 'Cash' },
      { id: 'p2', type: 'payment', date: '2026-11-04', title: 'Payment for INV-2', amount: 200, status: 'Cash', excludedFromBalance: true },
    ];
    expect(summarizeActivity(entries)).toEqual({
      totalBilled: 100,
      totalPaid: 30,
      outstanding: 70,
      overdueAmount: 100,
      invoiceCount: 1,
      otherCurrencyCount: 0,
    });
  });
});

describe('backup compatibility', () => {
  it('a cancelled invoice keeps its cancellation through export and import', () => {
    const tables = realisticBackupTables();
    tables.invoices = tables.invoices.map((inv) => ({ ...inv, cancelledAt: 1_763_000_000_000 }));
    const restored = validateBackupPayload(serializeBackupPayload(buildBackupPayload(tables, EMPTY_BACKUP_ASSETS, '1.0.0', 1000)));
    expect(restored.tables.invoices.every((inv) => inv.cancelledAt === 1_763_000_000_000)).toBe(true);
  });

  it('older backups without the field restore as active invoices', () => {
    const tables = realisticBackupTables();
    tables.invoices = tables.invoices.map((inv) => {
      const { cancelledAt: _omit, ...rest } = inv;
      return rest as typeof inv;
    });
    const restored = validateBackupPayload(serializeBackupPayload(buildBackupPayload(tables, EMPTY_BACKUP_ASSETS, '1.0.0', 1000)));
    expect(restored.tables.invoices.every((inv) => inv.cancelledAt === null)).toBe(true);
  });
});

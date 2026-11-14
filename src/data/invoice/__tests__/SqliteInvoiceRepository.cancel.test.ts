jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { SqliteDashboardRepository } from '@/data/dashboard/SqliteDashboardRepository';
import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { SqlitePaymentRepository } from '@/data/payment/SqlitePaymentRepository';
import { summarizeDashboard } from '@/domain/dashboard/calculations';
import { InvoiceCancelledError } from '@/domain/invoice/errors';

import { SqliteInvoiceRepository } from '../SqliteInvoiceRepository';

const T = 1_760_000_000_000;

function count(table: string, where = ''): number {
  return (getTestDatabase().sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get() as { n: number }).n;
}

beforeEach(() => {
  __resetDatabaseForTests();
  // Customer c1 with invoices inv1 (one 100 line, a 50 payment) and inv2 (no lines) — see `seedBusinessData`.
  getTestDatabase().seedBusinessData();
});

/** Cancel/Void on real SQLite — kept, not deleted; no longer active; no edits or new payments. */
describe('cancelling an invoice (real SQLite)', () => {
  it('stamps cancelled_at once and keeps the number, lines and payment history', async () => {
    const repo = new SqliteInvoiceRepository();

    const cancelled = await repo.cancel('inv1');
    expect(cancelled.cancelledAt).toEqual(expect.any(String));
    expect(cancelled.invoiceNumber).toBe('INV-1');
    expect(cancelled.items).toHaveLength(1);
    expect(count('payment', "WHERE invoice_id = 'inv1'")).toBe(1);

    // Idempotent: a second cancel keeps the original time.
    const again = await repo.cancel('inv1');
    expect(again.cancelledAt).toBe(cancelled.cancelledAt);

    // Persisted, and nothing else changed.
    expect((await new SqliteInvoiceRepository().getById('inv1'))?.cancelledAt).toBe(cancelled.cancelledAt);
    expect((await repo.getById('inv2'))?.cancelledAt).toBeNull();
    expect(count('invoice')).toBe(2);
  });

  it('refuses edits to a cancelled invoice', async () => {
    const repo = new SqliteInvoiceRepository();
    await repo.cancel('inv1');
    await expect(
      repo.update('inv1', { issueDate: '2026-11-01', dueDate: null, notes: 'changed', terms: null, items: [] }),
    ).rejects.toBeInstanceOf(InvoiceCancelledError);
    expect((await repo.getById('inv1'))?.items).toHaveLength(1);
  });

  it('refuses new payments but keeps (and still allows correcting) existing ones', async () => {
    await new SqliteInvoiceRepository().cancel('inv1');
    const payments = new SqlitePaymentRepository();

    await expect(
      payments.create({
        invoiceId: 'inv1',
        invoiceNumber: 'INV-1',
        customerId: 'c1',
        customerName: 'Client Co',
        amount: 10,
        paymentDate: '2026-11-05',
        method: 'cash',
        reference: null,
        notes: null,
      }),
    ).rejects.toBeInstanceOf(InvoiceCancelledError);
    expect(count('payment')).toBe(1);

    const corrected = await payments.update('p1', { amount: 50, paymentDate: '2026-11-03', method: 'cash', reference: 'Fixed ref', notes: null });
    expect(corrected.reference).toBe('Fixed ref');
  });

  it('drops out of dashboard totals but stays listed', async () => {
    const before = summarizeDashboard(await new SqliteDashboardRepository().getInvoiceEntries(), { today: '2026-11-14' });
    expect(before.totalSales).toBe(100);

    await new SqliteInvoiceRepository().cancel('inv1');
    const after = summarizeDashboard(await new SqliteDashboardRepository().getInvoiceEntries(), { today: '2026-11-14' });

    expect(after).toMatchObject({ totalSales: 0, totalPaid: 0, totalOutstanding: 0, totalOverdue: 0, invoiceCount: 1 });
    expect(after.recentInvoices.find((r) => r.invoiceId === 'inv1')?.status).toBe('cancelled');
  });

  it('does not reduce the monthly invoice count (no free-plan bypass), while delete still works', async () => {
    const repo = new SqliteInvoiceRepository();
    const window = [T - 1, T + 1] as const;
    expect(await repo.countCreatedBetween(...window)).toBe(2);

    await repo.cancel('inv1');
    expect(await repo.countCreatedBetween(...window)).toBe(2);

    await repo.delete('inv2');
    expect(count('invoice')).toBe(1);
  });
});

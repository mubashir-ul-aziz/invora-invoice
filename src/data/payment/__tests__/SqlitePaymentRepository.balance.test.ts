jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { PaymentExceedsBalanceError } from '@/domain/payment/errors';
import type { PaymentInput } from '@/domain/payment/types';

import { SqlitePaymentRepository } from '../SqlitePaymentRepository';

const T = 1_760_000_000_000;

/** One invoice whose lines total 100.25 (60.10 + 40.15), no payments yet. */
function seedInvoice(): void {
  getTestDatabase().sqlite.exec(`
    INSERT INTO business (id, share_slug, created_at, updated_at) VALUES ('default', 'acme', ${T}, ${T});
    INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'Client Co', ${T}, ${T});
    INSERT INTO invoice (id, invoice_number, customer_id, customer_name, invoice_type, issue_date, created_at, updated_at)
      VALUES ('inv1', 'INV-1', 'c1', 'Client Co', 'general', '2026-11-01', ${T}, ${T});
    INSERT INTO invoice_item (id, invoice_id, item_name, unit_price, subtotal, discount_amount, tax_amount, line_total)
      VALUES ('li1', 'inv1', 'A', 60.10, 60.10, 0, 0, 60.10), ('li2', 'inv1', 'B', 40.15, 40.15, 0, 0, 40.15);
  `);
}

function pay(amount: number): PaymentInput {
  return {
    invoiceId: 'inv1',
    invoiceNumber: 'INV-1',
    customerId: 'c1',
    customerName: 'Client Co',
    amount,
    paymentDate: '2026-11-02',
    method: 'cash',
    reference: null,
    notes: null,
  };
}

function paymentCount(): number {
  return (getTestDatabase().sqlite.prepare('SELECT COUNT(*) AS n FROM payment').get() as { n: number }).n;
}

beforeEach(() => {
  __resetDatabaseForTests();
  seedInvoice();
});

/** BUG-16 — the repository itself refuses overpayments, so a stale screen can't record one. */
describe('SqlitePaymentRepository balance guard (real SQLite)', () => {
  it('accepts partial and exact-balance payments with cent-accurate rounding', async () => {
    const repo = new SqlitePaymentRepository();
    await repo.create(pay(0.1));
    await repo.create(pay(0.2));
    await repo.create(pay(99.95)); // 0.1 + 0.2 + 99.95 = 100.25 exactly
    expect(paymentCount()).toBe(3);
  });

  it('rejects a payment on a fully paid invoice, saying so, and writes nothing', async () => {
    const repo = new SqlitePaymentRepository();
    await repo.create(pay(100.25));

    const attempt = repo.create(pay(0.01));
    await expect(attempt).rejects.toBeInstanceOf(PaymentExceedsBalanceError);
    await expect(repo.create(pay(0.01))).rejects.toMatchObject({ available: 0, message: 'This invoice is already fully paid.' });
    expect(paymentCount()).toBe(1);
  });

  it('rejects a payment above the remaining balance and reports what is available', async () => {
    const repo = new SqlitePaymentRepository();
    await repo.create(pay(50));
    await expect(repo.create(pay(50.26))).rejects.toMatchObject({ available: 50.25 });
    expect(paymentCount()).toBe(1);
  });

  it('two stale screens paying the full balance at once record only one payment', async () => {
    const repo = new SqlitePaymentRepository();
    const results = await Promise.allSettled([repo.create(pay(100.25)), repo.create(pay(100.25))]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(paymentCount()).toBe(1);
  });

  it('edits are checked against the total minus the other payments, and deleting reopens the balance', async () => {
    const repo = new SqlitePaymentRepository();
    const first = await repo.create(pay(30));
    const second = await repo.create(pay(70.25));

    await expect(
      repo.update(first.id, { amount: 30.01, paymentDate: '2026-11-02', method: 'cash', reference: null, notes: null }),
    ).rejects.toMatchObject({ available: 30 });
    expect((await repo.getById(first.id))?.amount).toBe(30);

    const edited = await repo.update(first.id, { amount: 25, paymentDate: '2026-11-03', method: 'card', reference: 'R', notes: null });
    expect(edited).toMatchObject({ amount: 25, method: 'card', reference: 'R' });

    await repo.delete(second.id);
    await repo.create(pay(75.25));
    expect(paymentCount()).toBe(2);
  });
});

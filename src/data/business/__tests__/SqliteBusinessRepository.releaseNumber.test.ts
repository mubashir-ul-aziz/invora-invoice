jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { SqliteBusinessRepository } from '../SqliteBusinessRepository';

const T = 1_760_000_000_000;

function nextNumber(): number {
  return (getTestDatabase().sqlite.prepare('SELECT next_invoice_number AS next FROM business').get() as { next: number }).next;
}

function seedBusiness(next = 1, prefix = 'INV-') {
  getTestDatabase().sqlite.exec(
    `INSERT INTO business (id, name, share_slug, business_code, invoice_prefix, next_invoice_number, created_at, updated_at)
     VALUES ('default', 'Acme', 'acme', 'ABC123', '${prefix}', ${next}, ${T}, ${T})`,
  );
}

beforeEach(() => {
  __resetDatabaseForTests();
});

/** M-01 — a reserved number whose invoice was never saved is given back, so retries leave no gap. */
describe('SqliteBusinessRepository.releaseInvoiceNumber (real SQLite)', () => {
  it('gives back the latest reservation, so the next reservation reuses it', async () => {
    seedBusiness();
    const repo = new SqliteBusinessRepository();
    const reserved = await repo.reserveNextInvoiceNumber();

    expect(await repo.releaseInvoiceNumber(reserved)).toBe(true);
    expect(nextNumber()).toBe(1);
    expect(await repo.reserveNextInvoiceNumber()).toBe('INV-01');
  });

  it('never undoes a later reservation', async () => {
    seedBusiness();
    const repo = new SqliteBusinessRepository();
    const first = await repo.reserveNextInvoiceNumber();
    await repo.reserveNextInvoiceNumber();

    expect(await repo.releaseInvoiceNumber(first)).toBe(false);
    expect(nextNumber()).toBe(3);
  });

  it('does nothing when an invoice already uses the number, or the prefix changed', async () => {
    seedBusiness(5);
    const db = getTestDatabase().sqlite;
    db.exec(
      `INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'Client Co', ${T}, ${T});
       INSERT INTO invoice (id, invoice_number, customer_id, customer_name, invoice_type, issue_date, created_at, updated_at)
         VALUES ('i4', 'INV-04', 'c1', 'Client Co', 'general', '2026-01-01', ${T}, ${T});`,
    );
    const repo = new SqliteBusinessRepository();

    expect(await repo.releaseInvoiceNumber('INV-04')).toBe(false);
    expect(await repo.releaseInvoiceNumber('QA-04')).toBe(false);
    expect(nextNumber()).toBe(5);
  });
});

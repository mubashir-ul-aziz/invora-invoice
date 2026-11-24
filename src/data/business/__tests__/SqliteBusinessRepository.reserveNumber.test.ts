jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { SqliteBusinessRepository } from '../SqliteBusinessRepository';

const T = 1_760_000_000_000;

function businessRow() {
  return getTestDatabase()
    .sqlite.prepare('SELECT name, business_code AS code, invoice_prefix AS prefix, next_invoice_number AS next FROM business')
    .all() as { name: string; code: string | null; prefix: string; next: number }[];
}

beforeEach(() => {
  __resetDatabaseForTests();
});

/** BUG-13 — invoice-number reservation is atomic on real SQLite. */
describe('SqliteBusinessRepository.reserveNextInvoiceNumber (real SQLite)', () => {
  it('gives 20 concurrent reservations 20 unique, consecutive numbers', async () => {
    getTestDatabase().sqlite.exec(
      `INSERT INTO business (id, name, share_slug, business_code, invoice_prefix, next_invoice_number, created_at, updated_at)
       VALUES ('default', 'Acme', 'acme', 'ABC123', 'INV-', 5, ${T}, ${T})`,
    );
    const repo = new SqliteBusinessRepository();

    const numbers = await Promise.all(Array.from({ length: 20 }, () => repo.reserveNextInvoiceNumber()));

    expect(new Set(numbers).size).toBe(20);
    expect([...numbers].sort((a, b) => Number(a.split('-').pop()) - Number(b.split('-').pop()))).toEqual(
      Array.from({ length: 20 }, (_, i) => `INV-${String(i + 5).padStart(2, '0')}`),
    );
    expect(businessRow()).toEqual([{ name: 'Acme', code: 'ABC123', prefix: 'INV-', next: 25 }]);
  });

  it('on a fresh install, concurrent first reservations create one business row and never collide', async () => {
    const repo = new SqliteBusinessRepository();

    const numbers = await Promise.all(Array.from({ length: 5 }, () => repo.reserveNextInvoiceNumber()));

    const rows = businessRow();
    expect(rows).toHaveLength(1);
    expect(rows[0].code).toMatch(/\S/);
    expect(new Set(numbers).size).toBe(5);
    expect(numbers.sort()).toEqual(['INV-01', 'INV-02', 'INV-03', 'INV-04', 'INV-05']);
    expect(rows[0].next).toBe(6);
  });

  it('keeps the existing prefix and sequence, and fills a missing business code once', async () => {
    getTestDatabase().sqlite.exec(
      `INSERT INTO business (id, name, share_slug, invoice_prefix, next_invoice_number, created_at, updated_at)
       VALUES ('default', 'Legacy Co', 'legacy', 'QA-', 7, ${T}, ${T})`,
    );
    const repo = new SqliteBusinessRepository();

    const first = await repo.reserveNextInvoiceNumber();
    const second = await repo.reserveNextInvoiceNumber();

    const [row] = businessRow();
    expect(row.code).toMatch(/\S/);
    expect(first).toBe('QA-07');
    expect(second).toBe('QA-08');
    expect(row).toMatchObject({ name: 'Legacy Co', prefix: 'QA-', next: 9 });
  });

  it('skips a number an existing invoice already uses (e.g. an old INV-10 after the restart at 01)', async () => {
    const db = getTestDatabase().sqlite;
    db.exec(
      `INSERT INTO business (id, name, share_slug, business_code, invoice_prefix, next_invoice_number, created_at, updated_at)
       VALUES ('default', 'Acme', 'acme', '483920', 'INV-', 10, ${T}, ${T});
       INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'Client Co', ${T}, ${T});
       INSERT INTO invoice (id, invoice_number, customer_id, customer_name, invoice_type, issue_date, created_at, updated_at)
         VALUES ('old10', 'INV-10', 'c1', 'Client Co', 'general', '2026-01-01', ${T}, ${T}),
                ('old11', 'INV-11', 'c1', 'Client Co', 'general', '2026-01-02', ${T}, ${T});`,
    );
    const repo = new SqliteBusinessRepository();

    expect(await repo.reserveNextInvoiceNumber()).toBe('INV-12');
    expect(businessRow()[0].next).toBe(13);
  });
});

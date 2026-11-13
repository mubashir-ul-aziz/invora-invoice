jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { CustomerHasBillingHistoryError } from '@/domain/customer/errors';

import { SqliteCustomerRepository } from '../SqliteCustomerRepository';

const T = 1_760_000_000_000;

function count(table: string, where = ''): number {
  const row = getTestDatabase().sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get() as { n: number };
  return row.n;
}

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('SqliteCustomerRepository.delete (BUG-07, real SQLite)', () => {
  it('refuses a customer with invoices/payments with a typed error, keeping the customer and its history', async () => {
    getTestDatabase().seedBusinessData(); // customer c1 with two invoices and a payment
    const repo = new SqliteCustomerRepository();

    await expect(repo.delete('c1')).rejects.toBeInstanceOf(CustomerHasBillingHistoryError);

    expect(count('customer', "WHERE id = 'c1'")).toBe(1);
    expect(count('invoice', "WHERE customer_id = 'c1'")).toBe(2);
    expect(count('payment', "WHERE customer_id = 'c1'")).toBe(1);
  });

  it('still deletes a customer with no invoices or payments', async () => {
    const { sqlite } = getTestDatabase();
    sqlite.exec(`INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c2', 'Fresh Lead', ${T}, ${T})`);
    const repo = new SqliteCustomerRepository();

    await repo.delete('c2');

    expect(count('customer', "WHERE id = 'c2'")).toBe(0);
  });
});

/**
 * Jest-only: a real, in-memory SQLite database (Node's built-in `node:sqlite`)
 * created from the app's own `CREATE_TABLES_SQL`, exposed through the same
 * `getDatabase()`/`getDrizzle()` seam as `db/client.ts`. Lets tests run the
 * real `Sqlite*` repositories against real SQL — e.g. to prove an account or
 * subscription flow leaves every business table's row count unchanged.
 *
 * Usage in a test file:
 *   jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());
 * Never imported by app code.
 */
import { drizzle } from 'drizzle-orm/sqlite-proxy';

import { CREATE_TABLES_SQL, schema } from './schema';

interface StatementSync {
  run(...params: unknown[]): unknown;
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
  setReturnArrays(enabled: boolean): void;
}

interface DatabaseSync {
  exec(sql: string): void;
  prepare(sql: string): StatementSync;
}

/** Every table that holds the user's business data — never touched by sign-in, sign-out or subscription changes. */
export const BUSINESS_TABLES = [
  'business',
  'social_link',
  'payment_method',
  'item',
  'customer',
  'invoice',
  'invoice_item',
  'payment',
  'app_settings',
  'backup_log',
] as const;

export function createTestDatabase() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync: Database } = require('node:sqlite') as { DatabaseSync: new (path: string) => DatabaseSync };
  const sqlite = new Database(':memory:');
  sqlite.exec(CREATE_TABLES_SQL);

  const db = drizzle(
    async (sql, params, method) => {
      const statement = sqlite.prepare(sql);
      if (method === 'run') {
        statement.run(...params);
        return { rows: [] };
      }
      statement.setReturnArrays(true);
      if (method === 'get') {
        return { rows: statement.get(...params) as unknown[] };
      }
      return { rows: statement.all(...params) as unknown[][] };
    },
    { schema },
  );

  return {
    sqlite,
    db,
    /** One realistic row in every business table (two invoices, so a count change is visible either way). */
    seedBusinessData(): void {
      const t = 1_760_000_000_000;
      sqlite.exec(`
        INSERT INTO business (id, share_slug, created_at, updated_at) VALUES ('default', 'acme', ${t}, ${t});
        INSERT INTO social_link (id, business_id, platform, value) VALUES ('s1', 'default', 'website', 'acme.test');
        INSERT INTO payment_method (id, business_id, type, provider_name, account_id, created_at, updated_at) VALUES ('pm1', 'default', 'bank', 'Acme Bank', '0123', ${t}, ${t});
        INSERT INTO item (id, name, created_at, updated_at) VALUES ('i1', 'Consulting', ${t}, ${t});
        INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'Client Co', ${t}, ${t});
        INSERT INTO invoice (id, invoice_number, customer_id, customer_name, invoice_type, issue_date, created_at, updated_at)
          VALUES ('inv1', 'INV-1', 'c1', 'Client Co', 'general', '2026-11-01', ${t}, ${t}),
                 ('inv2', 'INV-2', 'c1', 'Client Co', 'general', '2026-11-02', ${t}, ${t});
        INSERT INTO invoice_item (id, invoice_id, item_name, unit_price, subtotal, discount_amount, tax_amount, line_total)
          VALUES ('li1', 'inv1', 'Consulting', 100, 100, 0, 0, 100);
        INSERT INTO payment (id, invoice_id, invoice_number, customer_id, customer_name, amount, payment_date, method, created_at, updated_at)
          VALUES ('p1', 'inv1', 'INV-1', 'c1', 'Client Co', 50, '2026-11-03', 'cash', ${t}, ${t});
        INSERT INTO app_settings (id, created_at, updated_at) VALUES ('default', ${t}, ${t});
        INSERT INTO backup_log (id, direction, trigger, status, started_at) VALUES ('b1', 'export', 'manual', 'success', ${t});
      `);
    },
    /** Row count of each business table, for before/after comparisons. */
    businessRowCounts(): Record<string, number> {
      return Object.fromEntries(
        BUSINESS_TABLES.map((table) => [
          table,
          (sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n,
        ]),
      );
    },
  };
}

export type TestDatabase = ReturnType<typeof createTestDatabase>;

let current: TestDatabase | null = null;

/** The database the mocked client is serving. Created on first use. */
export function getTestDatabase(): TestDatabase {
  if (!current) {
    current = createTestDatabase();
  }
  return current;
}

/** Replacement for `@/data/db/client` in a `jest.mock` factory. */
export function mockDbClientModule() {
  return {
    getDatabase: async () => undefined,
    getDrizzle: () => getTestDatabase().db,
    subscribeToDataChanges: () => () => undefined,
    __resetDatabaseForTests: () => {
      current = null;
    },
  };
}

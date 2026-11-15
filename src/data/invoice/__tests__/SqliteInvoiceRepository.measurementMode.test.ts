jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { INVOICE_ITEM_COLUMN_UPGRADES } from '@/data/db/schema';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { sumInvoiceTotals } from '@/domain/invoice/calculations';
import { EMPTY_INVOICE_ITEM_INPUT, invoiceItemInputFromSnapshot, type InvoiceInput, type InvoiceItemInput } from '@/domain/invoice/types';

import { SqliteInvoiceRepository } from '../SqliteInvoiceRepository';

const calculatedLine: InvoiceItemInput = {
  ...EMPTY_INVOICE_ITEM_INPUT,
  pricingMethodId: 'area',
  itemName: 'Calculated floor',
  quantity: null,
  length: 12,
  width: 12,
  lengthUnit: 'm',
  measurementMode: 'calculate',
  unitPrice: 10,
  taxPercent: 20,
};

const directLine: InvoiceItemInput = {
  ...EMPTY_INVOICE_ITEM_INPUT,
  pricingMethodId: 'area',
  itemName: 'Direct floor',
  quantity: null,
  // Earlier Calculate-mode inputs, kept for switching back — never priced in Enter Total mode.
  length: 99,
  width: 99,
  lengthUnit: 'ft',
  measurementMode: 'total',
  totalMeasurement: 144,
  unitPrice: 10,
  taxPercent: 20,
};

const input = (items: InvoiceItemInput[]): InvoiceInput => ({
  customerId: 'c1',
  customerName: 'Client Co',
  invoiceTypeId: 'area',
  issueDate: '2026-11-16',
  dueDate: null,
  notes: null,
  terms: null,
  currency: 'USD',
  items,
});

beforeEach(() => {
  __resetDatabaseForTests();
  const testDb = getTestDatabase();
  testDb.seedBusinessData();
  // The app's repositories use expo-sqlite's *synchronous* `db.transaction(cb)`
  // (see `SqliteInvoiceRepository.create`). The test harness's proxy driver
  // only has an async transaction, so mirror the device's synchronous
  // BEGIN/COMMIT/ROLLBACK here — every statement inside still runs as real SQL.
  const { sqlite, db } = testDb;
  (db as unknown as { transaction: (cb: (tx: unknown) => void) => void }).transaction = (cb) => {
    sqlite.exec('BEGIN');
    try {
      cb(db);
      sqlite.exec('COMMIT');
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  };
});

describe('measurement mode persistence (real SQLite)', () => {
  it('saves and reopens both modes with the same amounts', async () => {
    const repo = new SqliteInvoiceRepository();
    const created = await repo.create('INV-100', input([calculatedLine, directLine]));

    const reopened = await new SqliteInvoiceRepository().getById(created.id);
    const [calc, direct] = reopened!.items;
    expect(calc).toEqual(expect.objectContaining({ measurementMode: 'calculate', totalMeasurement: null, subtotal: 1440, lineTotal: 1728 }));
    expect(direct).toEqual(
      expect.objectContaining({
        measurementMode: 'total',
        totalMeasurement: 144,
        lengthUnit: 'ft',
        length: 99,
        width: 99,
        subtotal: 1440,
        taxAmount: 288,
        lineTotal: 1728,
      }),
    );
    expect(sumInvoiceTotals(reopened!.items).grandTotal).toBe(3456);
  });

  it('keeps the mode and measurement through an edit, and through a duplicate', async () => {
    const repo = new SqliteInvoiceRepository();
    const created = await repo.create('INV-101', input([directLine]));

    // Edit: reload into the draft shape (as Edit Invoice does) and save with a new rate.
    const editLines = created.items.map(invoiceItemInputFromSnapshot).map((line) => ({ ...line, unitPrice: 12 }));
    const updated = await repo.update(created.id, { issueDate: '2026-11-16', dueDate: null, notes: 'edited', terms: null, items: editLines });
    expect(updated.items[0]).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, subtotal: 1728 }));

    // Duplicate: the same lines saved as a brand-new invoice.
    const duplicate = await repo.create('INV-102', input(updated.items.map(invoiceItemInputFromSnapshot)));
    expect(duplicate.items[0]).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, subtotal: 1728 }));
  });

  it('never persists a stale direct total on a Calculate line', async () => {
    const repo = new SqliteInvoiceRepository();
    const created = await repo.create('INV-103', input([{ ...calculatedLine, totalMeasurement: 5 }]));
    expect(created.items[0].totalMeasurement).toBeNull();
    expect(created.items[0].subtotal).toBe(1440);
  });
});

describe('migration of an existing database', () => {
  it('adds the columns to an old invoice_item table, leaving every existing line on Calculate with its totals untouched', async () => {
    const { sqlite } = getTestDatabase();
    // Recreate the pre-feature table shape: drop the two new columns.
    sqlite.exec('ALTER TABLE invoice_item DROP COLUMN measurement_mode;');
    sqlite.exec('ALTER TABLE invoice_item DROP COLUMN total_measurement;');
    sqlite.exec(`
      INSERT INTO invoice (id, invoice_number, customer_id, customer_name, invoice_type, issue_date, created_at, updated_at)
        VALUES ('old', 'INV-OLD', 'c1', 'Client Co', 'area', '2026-01-01', 1, 1);
      INSERT INTO invoice_item (id, invoice_id, pricing_method, item_name, length, width, length_unit, unit_price, subtotal, discount_amount, tax_amount, line_total)
        VALUES ('old_line', 'old', 'area', 'Old floor', 5, 4, 'm', 25, 500, 0, 100, 600);
    `);

    // The same idempotent upgrade `ensureInvoiceItemColumns()` (db/client.ts) runs at startup.
    const runUpgrade = () => {
      const existing = new Set(
        (sqlite.prepare('PRAGMA table_info(invoice_item);').all() as { name: string }[]).map((col) => col.name),
      );
      for (const { column, definition } of INVOICE_ITEM_COLUMN_UPGRADES) {
        if (!existing.has(column)) {
          sqlite.exec(`ALTER TABLE invoice_item ADD COLUMN ${column} ${definition};`);
        }
      }
    };
    runUpgrade();
    runUpgrade(); // a second launch is a no-op

    const old = await new SqliteInvoiceRepository().getById('old');
    expect(old!.items[0]).toEqual(
      expect.objectContaining({ measurementMode: 'calculate', totalMeasurement: null, subtotal: 500, taxAmount: 100, lineTotal: 600 }),
    );
  });
});

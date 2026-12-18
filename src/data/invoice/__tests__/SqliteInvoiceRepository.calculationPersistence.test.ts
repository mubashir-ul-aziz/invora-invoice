jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { sumInvoiceTotals } from '@/domain/invoice/calculations';
import { EMPTY_INVOICE_ITEM_INPUT, invoiceItemInputFromSnapshot, type InvoiceInput, type InvoiceItemInput } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';

import { SqliteInvoiceRepository } from '../SqliteInvoiceRepository';

/**
 * Step 6: saved invoices keep exactly the numbers that were priced, through a
 * restart, an edit and a duplicate, on real SQLite. Expected values are QA's
 * independently computed figures (QA_INVOICE_TEST_EVIDENCE) written as literals.
 */

const item = (method: InvoiceTypeId, overrides: Partial<InvoiceItemInput>): InvoiceItemInput => ({
  ...EMPTY_INVOICE_ITEM_INPUT,
  pricingMethodId: method,
  itemName: 'Line',
  quantity: null,
  ...overrides,
});

const invoiceInput = (method: InvoiceTypeId, items: InvoiceItemInput[], currency = 'USD'): InvoiceInput => ({
  customerId: 'c1',
  customerName: 'QA Test Customer',
  invoiceTypeId: method,
  issueDate: '2026-11-22',
  dueDate: null,
  notes: null,
  terms: null,
  currency,
  items,
});

const WEIGHT_LINES = [
  item('weight', { weight: 10, weightUnit: 'kg', unitPrice: 5 }),
  item('weight', { weight: 2.5, weightUnit: 'lb', unitPrice: 3.2, taxPercent: 5 }),
  item('weight', { weight: 750, weightUnit: 'g', unitPrice: 0.02, discountPercent: 10 }),
  item('weight', { weight: 4.75, weightUnit: 'oz', unitPrice: 1.1 }),
  item('weight', { weight: 10, weightUnit: 'kg', priceMode: 'total', totalPrice: 45 }),
];

const VOLUME_LINES = [
  item('volume', { length: 2, width: 3, height: 4, lengthUnit: 'm', unitPrice: 5 }),
  item('volume', { measurementMode: 'total', totalMeasurement: 24, lengthUnit: 'm', unitPrice: 5 }),
  item('volume', { length: 50, width: 40, height: 30, lengthUnit: 'cm', unitPrice: 0.01 }),
  item('volume', { length: 2, width: 3, height: 4, lengthUnit: 'm', unitPrice: 5, discountPercent: 10, taxPercent: 20 }),
];

beforeEach(() => {
  __resetDatabaseForTests();
  const { sqlite, db } = getTestDatabase();
  sqlite.exec(`INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'QA Test Customer', 1, 1)`);
  // Same synchronous BEGIN/COMMIT shim as SqliteInvoiceRepository.measurementMode.test.ts (the device's
  // expo-sqlite transaction is synchronous; the harness driver's is async). Every statement is real SQL.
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

describe('saved invoice calculations persist exactly (real SQLite)', () => {
  it('weight invoice (QA-973269-5): line totals and grand total survive save and restart', async () => {
    const created = await new SqliteInvoiceRepository().create('QA-1', invoiceInput('weight', WEIGHT_LINES));
    expect(created.items.map((line) => line.lineTotal)).toEqual([50, 8.4, 13.5, 5.23, 45]);

    const reopened = await new SqliteInvoiceRepository().getById(created.id);
    expect(reopened!.items.map((line) => line.lineTotal)).toEqual([50, 8.4, 13.5, 5.23, 45]);
    expect(reopened!.items.map((line) => line.weight)).toEqual([10, 2.5, 750, 4.75, 10]);
    expect(sumInvoiceTotals(reopened!.items)).toEqual({ subtotal: 123.23, discountTotal: 1.5, taxTotal: 0.4, grandTotal: 122.13 });
  });

  it('half-cent and large values are stored as priced (no float drift through SQLite REAL)', async () => {
    const created = await new SqliteInvoiceRepository().create(
      'QA-2',
      invoiceInput('general', [
        item('general', { quantity: 3, unitPrice: 333.335 }),
        item('general', { quantity: 1.5, unitPrice: 33.333 }),
        item('general', { quantity: 1, priceMode: 'total', totalPrice: 9_999_000_000 }),
      ]),
    );
    const reopened = await new SqliteInvoiceRepository().getById(created.id);
    expect(reopened!.items.map((line) => line.lineTotal)).toEqual([1000.01, 50, 9_999_000_000]);
    expect(reopened!.items.map((line) => line.unitPrice)).toEqual([333.335, 33.333, 0]);
    expect(sumInvoiceTotals(reopened!.items).grandTotal).toBe(9_999_001_050.01);
  });

  it('an area carried over to Enter Total is stored exactly, not as the 7.87 shown on screen (TC-INV-024)', async () => {
    const created = await new SqliteInvoiceRepository().create(
      'QA-3',
      invoiceInput('area', [
        item('area', { length: 3.5, width: 2.25, lengthUnit: 'm', measurementMode: 'total', totalMeasurement: 7.875, unitPrice: 10 }),
      ]),
    );
    const reopened = await new SqliteInvoiceRepository().getById(created.id);
    expect(reopened!.items[0].totalMeasurement).toBe(7.875);
    expect(reopened!.items[0].lineTotal).toBe(78.75);
  });

  it('editing a line recalculates it and keeps the invoice number (QA INV-16: $5 → $6 gives $993.60)', async () => {
    const repo = new SqliteInvoiceRepository();
    const created = await repo.create('QA-7', invoiceInput('volume', VOLUME_LINES));
    expect(sumInvoiceTotals(created.items).grandTotal).toBe(969.6);

    const items = created.items.map(invoiceItemInputFromSnapshot);
    items[0] = { ...items[0], unitPrice: 6 };
    const updated = await repo.update(created.id, { issueDate: created.issueDate, dueDate: null, notes: null, terms: null, items });

    const reopened = await new SqliteInvoiceRepository().getById(created.id);
    expect(updated.invoiceNumber).toBe('QA-7');
    expect(reopened!.invoiceNumber).toBe('QA-7');
    expect(reopened!.items[0].lineTotal).toBe(144);
    expect(sumInvoiceTotals(reopened!.items)).toEqual({ subtotal: 984, discountTotal: 12, taxTotal: 21.6, grandTotal: 993.6 });
  });

  it('a duplicate copies the lines and totals under a new number and currency is kept', async () => {
    const repo = new SqliteInvoiceRepository();
    const source = await repo.create('QB-2', invoiceInput('weight', WEIGHT_LINES, 'EUR'));

    const copy = await repo.create(
      'QB-7',
      invoiceInput('weight', source.items.map(invoiceItemInputFromSnapshot), source.currency ?? undefined),
    );

    expect(copy.id).not.toBe(source.id);
    expect(copy.invoiceNumber).toBe('QB-7');
    expect(copy.currency).toBe('EUR');
    expect(copy.items.map((line) => line.lineTotal)).toEqual(source.items.map((line) => line.lineTotal));
    expect(sumInvoiceTotals(copy.items).grandTotal).toBe(122.13);
    expect(await repo.list()).toHaveLength(2);
  });
});

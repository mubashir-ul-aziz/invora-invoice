jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { SqliteBackupRepository } from '@/data/backup/SqliteBackupRepository';
import { __resetDatabaseForTests } from '@/data/db/client';
import { business, customer, invoice, invoiceItem, item, payment, paymentMethod, socialLink } from '@/data/db/schema';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { SqliteInvoiceRepository } from '@/data/invoice/SqliteInvoiceRepository';
import { computeChecksum } from '@/domain/backup/checksum';
import { realisticBackupTables } from '@/domain/backup/testFixtures';
import { EMPTY_BACKUP_ASSETS, type BackupTables } from '@/domain/backup/types';
import { buildBackupPayload, serializeBackupPayload, validateBackupPayload } from '@/domain/backup/validation';
import { calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
import { invoiceItemInputFromSnapshot } from '@/domain/invoice/types';

function file(tables: BackupTables): string {
  return serializeBackupPayload(buildBackupPayload(tables, EMPTY_BACKUP_ASSETS, '1.0.0', 1000));
}

/** A current-format line in Enter Total mode (144 m² × 10, +20% tax). */
function directTotalTables(): BackupTables {
  const tables = realisticBackupTables();
  const [line] = tables.invoiceItems;
  return {
    ...tables,
    invoiceItems: [
      { ...line, measurementMode: 'total', totalMeasurement: 144, length: 2, width: 2, subtotal: 1440, taxAmount: 288, lineTotal: 1728 },
    ],
  };
}

beforeEach(() => {
  __resetDatabaseForTests();
  const { sqlite, db } = getTestDatabase();
  // Mirror expo-sqlite's synchronous transaction (see SqliteInvoiceRepository.measurementMode.test.ts).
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

describe('measurement mode in backup files', () => {
  it('an older backup without the new fields loads with the existing calculation behaviour', () => {
    const tables = realisticBackupTables();
    const legacy = {
      ...tables,
      invoiceItems: tables.invoiceItems.map(({ measurementMode: _m, totalMeasurement: _t, ...rest }) => rest),
    } as unknown as BackupTables;
    const [line] = validateBackupPayload(file(legacy)).tables.invoiceItems;
    expect(line.measurementMode).toBe('calculate');
    expect(line.totalMeasurement).toBeNull();
    // Its stored numbers are untouched, and recalculating (e.g. on a later edit) gives the same total.
    expect(line.lineTotal).toBe(48);
  });

  it('keeps the mode and direct total through export → file → import', () => {
    const [line] = validateBackupPayload(file(directTotalTables())).tables.invoiceItems;
    expect(line).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, lineTotal: 1728 }));
  });

  it('rejects an unknown measurement mode or a negative total', () => {
    const tamper = (patch: Record<string, unknown>) => {
      const json = JSON.parse(file(directTotalTables()));
      Object.assign(json.tables.invoiceItems[0], patch);
      json.checksum = computeChecksum(JSON.stringify({ tables: json.tables, assets: json.assets }));
      return JSON.stringify(json);
    };
    expect(() => validateBackupPayload(tamper({ measurementMode: 'guess' }))).toThrow();
    expect(() => validateBackupPayload(tamper({ totalMeasurement: -1 }))).toThrow();
  });
});

describe('backup round trip on real SQLite', () => {
  it('restores, re-exports and re-prices an Enter Total line identically', async () => {
    const restored = validateBackupPayload(file(directTotalTables()));
    await new SqliteBackupRepository().restoreAll(restored.tables);

    // Reopened through the app's own repository, it still prices from the direct total.
    const reopened = await new SqliteInvoiceRepository().getById('inv1');
    const [line] = reopened!.items;
    expect(line).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, lineTotal: 1728 }));
    expect(calculateLineTotal(toLineCalcInput(invoiceItemInputFromSnapshot(line)), 'area').lineTotal).toBe(1728);

    // Export again (the same per-table reads `exportSnapshot()` performs) and validate the new file.
    const { db } = getTestDatabase();
    const exported: BackupTables = {
      business: await db.select().from(business),
      socialLinks: await db.select().from(socialLink),
      paymentMethods: await db.select().from(paymentMethod),
      items: await db.select().from(item),
      customers: await db.select().from(customer),
      invoices: await db.select().from(invoice),
      invoiceItems: await db.select().from(invoiceItem),
      payments: await db.select().from(payment),
    };
    const [reExported] = validateBackupPayload(file(exported)).tables.invoiceItems;
    expect(reExported).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, lineTotal: 1728 }));
  });
});

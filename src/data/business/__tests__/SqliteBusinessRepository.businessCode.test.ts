jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';

import { SqliteBusinessRepository } from '../SqliteBusinessRepository';

const T = 1_760_000_000_000;

function storedCode(): string | null {
  const rows = getTestDatabase().sqlite.prepare('SELECT business_code AS code FROM business').all() as { code: string | null }[];
  expect(rows).toHaveLength(1);
  return rows[0].code;
}

function insertLegacyRow(code: string | null) {
  getTestDatabase()
    .sqlite.prepare(
      `INSERT INTO business (id, name, share_slug, business_code, invoice_prefix, next_invoice_number, created_at, updated_at)
       VALUES ('default', 'Legacy Co', 'legacy', ?, 'INV-', 3, ${T}, ${T})`,
    )
    .run(code);
}

beforeEach(() => {
  __resetDatabaseForTests();
});

/** Step 5 audit: a business code is generated once, never changes, and existing codes are never rewritten. */
describe('SqliteBusinessRepository business code stability (real SQLite)', () => {
  it('is generated once on first save as 6 digits, then survives edits, settings, units and an app restart', async () => {
    const repo = new SqliteBusinessRepository();
    const created = await repo.saveProfile(VALID_BUSINESS_PROFILE_INPUT);
    expect(created.businessCode).toMatch(/^[1-9]\d{5}$/);
    const code = created.businessCode;

    await repo.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT, businessName: 'Renamed Ltd', currency: 'EUR' });
    const settings = await repo.getInvoiceSettings();
    await repo.saveInvoiceSettings({ ...settings!, invoicePrefix: 'BILL-' });
    await repo.addCustomUnit('generic', 'roll');
    const number = await repo.reserveNextInvoiceNumber();

    // The code stays an internal Business ID; new invoice numbers no longer contain it.
    expect(number).toBe('BILL-01');
    expect(storedCode()).toBe(code);

    // "Restart": a fresh repository instance reading the same database.
    const afterRestart = await new SqliteBusinessRepository().getProfile();
    expect(afterRestart?.businessCode).toBe(code);
    expect((await new SqliteBusinessRepository().getInvoiceSettings())?.businessCode).toBe(code);
  });

  it.each([
    ['an old random 6-digit code', '483920'],
    ['a non-numeric legacy code', 'ABC123'],
  ])('keeps %s exactly as stored through every write', async (_name, legacy) => {
    insertLegacyRow(legacy);
    const repo = new SqliteBusinessRepository();

    expect((await repo.getProfile())?.businessCode).toBe(legacy);
    await repo.saveProfile(VALID_BUSINESS_PROFILE_INPUT);
    await repo.addCustomUnit('weight', 'stone');
    // The seeded counter (3) survives the profile save: only reservations move it (M-02).
    expect(await repo.reserveNextInvoiceNumber()).toBe('INV-03');
    expect(storedCode()).toBe(legacy);
  });

  it.each([
    ['missing (NULL)', null],
    ['empty', ''],
  ])('backfills a %s code once, and concurrent reads and writes all agree on it', async (_name, legacy) => {
    insertLegacyRow(legacy);
    const repo = new SqliteBusinessRepository();

    const results = await Promise.all([
      repo.getProfile(),
      repo.getInvoiceSettings(),
      repo.getProfile(),
      repo.saveProfile(VALID_BUSINESS_PROFILE_INPUT),
    ]);

    const code = storedCode();
    expect(code).toMatch(/^[1-9]\d{5}$/);
    expect(results.map((result) => result?.businessCode)).toEqual([code, code, code, code]);
    await repo.reserveNextInvoiceNumber();
    expect(storedCode()).toBe(code);
  });
});

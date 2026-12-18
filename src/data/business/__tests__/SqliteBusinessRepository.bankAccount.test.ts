jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { SqliteBusinessCardRepository } from '@/data/businessCard/SqliteBusinessCardRepository';
import { __resetDatabaseForTests } from '@/data/db/client';
import { BUSINESS_COLUMN_UPGRADES } from '@/data/db/schema';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';

import { SqliteBusinessRepository } from '../SqliteBusinessRepository';

function storedAccount(): string | null {
  const rows = getTestDatabase()
    .sqlite.prepare('SELECT bank_account_number AS value FROM business')
    .all() as { value: string | null }[];
  expect(rows).toHaveLength(1);
  return rows[0].value;
}

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('business.bank_account_number (real SQLite)', () => {
  it('is backfilled onto older installs as a nullable TEXT column', () => {
    expect(BUSINESS_COLUMN_UPGRADES).toContainEqual({ column: 'bank_account_number', definition: 'TEXT' });
  });

  it('saves, reads back, survives other saves, and clears to null', async () => {
    const repo = new SqliteBusinessRepository();
    const saved = await repo.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT, bankAccountNumber: '0011-2233-4455' });
    expect(saved.bankAccountNumber).toBe('0011-2233-4455');
    expect(storedAccount()).toBe('0011-2233-4455');

    // A profile save that leaves it out, an invoice-settings save, a custom unit and the card save all keep it.
    await repo.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT, businessName: 'Renamed' });
    const settings = await repo.getInvoiceSettings();
    await repo.saveInvoiceSettings({ ...settings!, invoicePrefix: 'BILL-' });
    await repo.addCustomUnit('generic', 'roll');
    await new SqliteBusinessCardRepository().saveCard({
      businessName: 'Renamed',
      ownerName: null,
      logoUri: null,
      phone: null,
      email: null,
      website: null,
      address: null,
      currency: 'USD',
      taxId: null,
      socialLinks: [],
    });
    expect(storedAccount()).toBe('0011-2233-4455');
    expect((await repo.getProfile())?.bankAccountNumber).toBe('0011-2233-4455');

    await repo.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT, bankAccountNumber: null });
    expect(storedAccount()).toBeNull();
  });
});

jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { SqliteBusinessCardRepository } from '@/data/businessCard/SqliteBusinessCardRepository';
import { __resetDatabaseForTests } from '@/data/db/client';
import { BUSINESS_COLUMN_UPGRADES } from '@/data/db/schema';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';

import { SqliteBusinessRepository } from '../SqliteBusinessRepository';

const SIGNATURE = {
  signatureUri: 'file:///data/branding/signature-1.svg',
  stampUri: 'file:///data/branding/stamp-1.png',
  signatoryName: 'Ali Khan',
  signatoryTitle: 'Owner',
};

function stored() {
  const rows = getTestDatabase()
    .sqlite.prepare(
      'SELECT signature_uri AS signatureUri, stamp_uri AS stampUri, signatory_name AS signatoryName, signatory_title AS signatoryTitle FROM business',
    )
    .all();
  expect(rows).toHaveLength(1);
  return rows[0];
}

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('business signature columns (real SQLite)', () => {
  it('are backfilled onto older installs as nullable TEXT columns', () => {
    for (const column of ['signature_uri', 'stamp_uri', 'signatory_name', 'signatory_title']) {
      expect(BUSINESS_COLUMN_UPGRADES).toContainEqual({ column, definition: 'TEXT' });
    }
  });

  it('save, read back, survive every other save of the row, and clear to null', async () => {
    const repo = new SqliteBusinessRepository();
    const saved = await repo.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT, ...SIGNATURE });
    expect(saved).toMatchObject(SIGNATURE);
    expect(stored()).toEqual(SIGNATURE);

    // A profile save that leaves them out, an invoice-settings save, a custom unit and the card save all keep them.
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
    expect(stored()).toEqual(SIGNATURE);
    expect(await repo.getProfile()).toMatchObject(SIGNATURE);

    await repo.saveProfile({
      ...VALID_BUSINESS_PROFILE_INPUT,
      signatureUri: null,
      stampUri: null,
      signatoryName: null,
      signatoryTitle: null,
    });
    expect(stored()).toEqual({ signatureUri: null, stampUri: null, signatoryName: null, signatoryTitle: null });
  });
});

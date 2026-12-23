jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { copyLegacyBankAccount, type LegacyBankAccountDatabase } from '@/data/db/legacyBankAccount';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { EMPTY_PAYMENT_METHOD_INPUT, type PaymentMethodInput } from '@/domain/paymentMethod/types';

import { InMemoryPaymentMethodRepository } from '../InMemoryPaymentMethodRepository';
import { ActivePaymentMethodLimitError, BusinessNotSetUpError, type PaymentMethodRepository } from '../PaymentMethodRepository';
import { SqlitePaymentMethodRepository } from '../SqlitePaymentMethodRepository';

const T = 1_760_000_000_000;

function addBusiness(bankAccountNumber: string | null = null): void {
  getTestDatabase()
    .sqlite.prepare('INSERT INTO business (id, share_slug, bank_account_number, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run('default', 'acme', bankAccountNumber, T, T);
}

function input(providerName: string, overrides: Partial<PaymentMethodInput> = {}): PaymentMethodInput {
  return { ...EMPTY_PAYMENT_METHOD_INPUT, providerName, accountId: `${providerName}-id`, ...overrides };
}

beforeEach(() => {
  __resetDatabaseForTests();
});

describe.each<[string, (hasBusiness: boolean) => PaymentMethodRepository]>([
  [
    'SqlitePaymentMethodRepository (real SQLite)',
    (hasBusiness) => {
      if (hasBusiness) addBusiness();
      return new SqlitePaymentMethodRepository();
    },
  ],
  ['InMemoryPaymentMethodRepository', (hasBusiness) => new InMemoryPaymentMethodRepository([], () => hasBusiness)],
])('%s', (_name, make) => {
  it('refuses a method before the business is saved', async () => {
    await expect(make(false).create(input('Meezan'))).rejects.toBeInstanceOf(BusinessNotSetUpError);
  });

  it('adds methods at the end and reads them back with every field', async () => {
    const repo = make(true);
    await repo.create(input('Meezan', { accountHolder: 'Acme Tiles', extraDetails: 'IBAN: PK36\nBranch 12' }));
    await repo.create(input('Stripe', { type: 'link', accountId: null, paymentLink: 'https://buy.stripe.com/x', showOnInvoice: false }));

    const list = await repo.list();
    expect(list.map((m) => [m.providerName, m.sortOrder])).toEqual([
      ['Meezan', 0],
      ['Stripe', 1],
    ]);
    expect(list[0]).toMatchObject({ type: 'bank', accountHolder: 'Acme Tiles', extraDetails: 'IBAN: PK36\nBranch 12', showOnInvoice: true });
    expect(list[1]).toMatchObject({ type: 'link', accountId: null, paymentLink: 'https://buy.stripe.com/x', showOnInvoice: false });
  });

  it('allows three active methods and refuses a fourth, on create and on update', async () => {
    const repo = make(true);
    const a = await repo.create(input('A', { isDefault: true }));
    await repo.create(input('B', { isDefault: true }));
    await repo.create(input('C', { isDefault: true }));
    await expect(repo.create(input('D', { isDefault: true }))).rejects.toBeInstanceOf(ActivePaymentMethodLimitError);
    const d = await repo.create(input('D'));
    await expect(repo.update(d.id, input('D', { isDefault: true }))).rejects.toBeInstanceOf(ActivePaymentMethodLimitError);
    const active = async () => (await repo.list()).filter((m) => m.isDefault).map((m) => m.providerName);
    expect(await active()).toEqual(['A', 'B', 'C']);

    // One already active can still be edited; turning it off frees its place.
    await repo.update(a.id, input('A2', { isDefault: true }));
    await repo.update(a.id, input('A2'));
    await repo.update(d.id, input('D', { isDefault: true }));
    expect(await active()).toEqual(['B', 'C', 'D']);
  });

  it('turns Active off when a method is hidden, freeing its place', async () => {
    const repo = make(true);
    const a = await repo.create(input('A', { isDefault: true }));
    await repo.create(input('B', { isDefault: true }));
    await repo.create(input('C', { isDefault: true }));

    expect(await repo.update(a.id, input('A', { isDefault: true, showOnInvoice: false }))).toMatchObject({ isDefault: false });
    expect(await repo.create(input('D', { isDefault: true }))).toMatchObject({ isDefault: true });
  });

  it('reorders and deletes', async () => {
    const repo = make(true);
    const a = await repo.create(input('A'));
    const b = await repo.create(input('B'));
    const c = await repo.create(input('C'));

    expect((await repo.reorder([c.id, a.id, b.id])).map((m) => m.providerName)).toEqual(['C', 'A', 'B']);
    await repo.delete(a.id);
    expect((await repo.list()).map((m) => m.providerName)).toEqual(['C', 'B']);
  });
});

it('reads a hidden method saved as active by an older version as not active', async () => {
  addBusiness();
  const repo = new SqlitePaymentMethodRepository();
  await repo.create(input('Old'));
  getTestDatabase().sqlite.exec('UPDATE payment_method SET is_default = 1, show_on_invoice = 0');
  expect(await repo.list()).toEqual([expect.objectContaining({ showOnInvoice: false, isDefault: false })]);
});

/** Adapts Node's SQLite to the async slice of expo-sqlite the one-time copy uses. */
function legacyDb(): LegacyBankAccountDatabase {
  const { sqlite } = getTestDatabase();
  return {
    getAllAsync: async <R>(sql: string, params: (string | number | null)[]) => sqlite.prepare(sql).all(...params) as R[],
    runAsync: async (sql, params) => sqlite.prepare(sql).run(...params),
  };
}

function storedBankAccountNumber(): string | null {
  return (getTestDatabase().sqlite.prepare('SELECT bank_account_number AS v FROM business').get() as { v: string | null }).v;
}

describe('copyLegacyBankAccount (real SQLite)', () => {
  it('copies the old bank account number into a default Bank method and leaves the column as it was', async () => {
    addBusiness('  0011-2233-4455 ');

    await expect(copyLegacyBankAccount(legacyDb(), T)).resolves.toBe(true);

    expect(await new SqlitePaymentMethodRepository().list()).toEqual([
      expect.objectContaining({
        id: 'pm_legacy_bank',
        type: 'bank',
        providerName: 'Bank',
        accountId: '0011-2233-4455',
        showOnInvoice: true,
        isDefault: true,
        sortOrder: 0,
      }),
    ]);
    expect(storedBankAccountNumber()).toBe('  0011-2233-4455 ');
  });

  it('does nothing without a number, without a business, or when methods already exist', async () => {
    await expect(copyLegacyBankAccount(legacyDb(), T)).resolves.toBe(false);

    addBusiness('   ');
    await expect(copyLegacyBankAccount(legacyDb(), T)).resolves.toBe(false);

    getTestDatabase().sqlite.exec("UPDATE business SET bank_account_number = '0011'");
    await new SqlitePaymentMethodRepository().create(input('Meezan'));
    await expect(copyLegacyBankAccount(legacyDb(), T)).resolves.toBe(false);
    expect((await new SqlitePaymentMethodRepository().list()).map((m) => m.providerName)).toEqual(['Meezan']);
  });
});

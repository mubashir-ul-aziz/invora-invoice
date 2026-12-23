/**
 * The repository-level read-only guard (`businessWriteGuards.ts`), the
 * backstop below the stores' own `assertBusinessWritable()` calls. It
 * catches writes that skip the stores and call a repository directly.
 */
import { SqliteBackupRepository } from '@/data/backup/SqliteBackupRepository';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { SqliteBusinessRepository } from '@/data/business/SqliteBusinessRepository';
import { InMemoryBusinessCardRepository } from '@/data/businessCard/InMemoryBusinessCardRepository';
import { SqliteBusinessCardRepository } from '@/data/businessCard/SqliteBusinessCardRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { SqliteCustomerRepository } from '@/data/customer/SqliteCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { SqliteInvoiceRepository } from '@/data/invoice/SqliteInvoiceRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { SqliteItemRepository } from '@/data/item/SqliteItemRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { SqlitePaymentRepository } from '@/data/payment/SqlitePaymentRepository';
import { SqlitePaymentMethodRepository } from '@/data/paymentMethod/SqlitePaymentMethodRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import { EMPTY_ITEM_INPUT } from '@/domain/item/types';
import { ReadOnlyModeError, assertBusinessWritable, setBusinessReadOnlySource } from '@/state/businessWriteGuard';

import {
  BACKUP_REPOSITORY_WRITES,
  BUSINESS_CARD_REPOSITORY_WRITES,
  BUSINESS_REPOSITORY_WRITES,
  CUSTOMER_REPOSITORY_WRITES,
  INVOICE_REPOSITORY_WRITES,
  ITEM_REPOSITORY_WRITES,
  PAYMENT_REPOSITORY_WRITES,
  PAYMENT_METHOD_REPOSITORY_WRITES,
  guardBusinessCardRepository,
  guardBusinessRepository,
  guardCustomerRepository,
  guardItemRepository,
  guardWrites,
} from '../businessWriteGuards';

jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

let locked = false;
let restoreSource: () => void;

beforeEach(() => {
  locked = false;
  restoreSource = setBusinessReadOnlySource(() => locked);
});

afterEach(() => {
  restoreSource();
});

/** Methods that only read. Anything else on a business repository must be in its guarded write list. */
const READS: Record<string, readonly string[]> = {
  SqliteBusinessRepository: ['getProfile', 'getInvoiceSettings', 'getInvoiceTypeSelection', 'getCustomUnits'],
  SqliteBusinessCardRepository: ['getCard'],
  SqliteCustomerRepository: ['list', 'getById'],
  SqliteItemRepository: ['list', 'getById'],
  SqliteInvoiceRepository: ['list', 'getById', 'countCreatedBetween'],
  SqlitePaymentRepository: ['list', 'listByInvoice', 'getById'],
  SqlitePaymentMethodRepository: ['list'],
  SqliteBackupRepository: ['exportAll', 'exportSnapshot'],
};

/**
 * TypeScript-`private` helpers. They're on the prototype but only callable
 * from inside the class, through `this`, which is the unwrapped repository,
 * and only from the public methods above. `ensureBusinessCode` is a lazy
 * backfill inside `getProfile` (a read), so viewing keeps working while read-only.
 */
const PRIVATE_HELPERS: Record<string, readonly string[]> = {
  SqliteBusinessRepository: ['ensureBusinessCode', 'reserveOneInvoiceNumber'],
  SqlitePaymentRepository: ['isInvoiceCancelled', 'availableFor'],
  SqlitePaymentMethodRepository: ['read'],
};

const WRITES: Record<string, readonly string[]> = {
  SqliteBusinessRepository: BUSINESS_REPOSITORY_WRITES,
  SqliteBusinessCardRepository: BUSINESS_CARD_REPOSITORY_WRITES,
  SqliteCustomerRepository: CUSTOMER_REPOSITORY_WRITES,
  SqliteItemRepository: ITEM_REPOSITORY_WRITES,
  SqliteInvoiceRepository: INVOICE_REPOSITORY_WRITES,
  SqlitePaymentRepository: PAYMENT_REPOSITORY_WRITES,
  SqlitePaymentMethodRepository: PAYMENT_METHOD_REPOSITORY_WRITES,
  SqliteBackupRepository: BACKUP_REPOSITORY_WRITES,
};

const SQLITE_REPOSITORIES = [
  SqliteBusinessRepository,
  SqliteBusinessCardRepository,
  SqliteCustomerRepository,
  SqliteItemRepository,
  SqliteInvoiceRepository,
  SqlitePaymentRepository,
  SqlitePaymentMethodRepository,
  SqliteBackupRepository,
];

function publicMethods(cls: { prototype: object }): string[] {
  return Object.getOwnPropertyNames(cls.prototype).filter(
    (name) => name !== 'constructor' && typeof (cls.prototype as Record<string, unknown>)[name] === 'function',
  );
}

describe('every business repository write method is guarded', () => {
  it.each(SQLITE_REPOSITORIES.map((cls) => [cls.name, cls] as const))(
    '%s: each method is either a known read or a guarded write',
    (name, cls) => {
      const known = new Set([...READS[name], ...WRITES[name], ...(PRIVATE_HELPERS[name] ?? [])]);
      const unclassified = publicMethods(cls).filter((method) => !known.has(method) && !method.startsWith('_'));
      // A new method on a business repository must be added to its *_WRITES list (or to READS here if it only reads).
      expect(unclassified).toEqual([]);
      for (const write of WRITES[name]) {
        expect(publicMethods(cls)).toContain(write);
      }
    },
  );
});

describe('guardWrites', () => {
  it('while read-only, refuses every write with a rejected promise and never calls the repository', async () => {
    locked = true;
    const customers = new InMemoryCustomerRepository();
    const createSpy = jest.spyOn(customers, 'create');
    const deleteSpy = jest.spyOn(customers, 'delete');
    const guarded = guardCustomerRepository(customers, assertBusinessWritable);

    const create = guarded.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Nope' });
    expect(create).toBeInstanceOf(Promise); // never a synchronous throw, so `.catch()` callers stay safe
    await expect(create).rejects.toBeInstanceOf(ReadOnlyModeError);
    await expect(guarded.delete('c1')).rejects.toBeInstanceOf(ReadOnlyModeError);

    expect(createSpy).not.toHaveBeenCalled();
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(await customers.list()).toEqual([]);
  });

  it('reads keep working while read-only', async () => {
    const items = new InMemoryItemRepository();
    const created = await items.create({ ...EMPTY_ITEM_INPUT, name: 'Widget' });
    locked = true;
    const guarded = guardItemRepository(items, assertBusinessWritable);

    expect(await guarded.list()).toHaveLength(1);
    expect((await guarded.getById(created.id))?.name).toBe('Widget');
  });

  it('every business profile, invoice settings, invoice type, custom unit, numbering and card write is refused', async () => {
    locked = true;
    const business = guardBusinessRepository(new InMemoryBusinessRepository(), assertBusinessWritable);
    const card = guardBusinessCardRepository(new InMemoryBusinessCardRepository(), assertBusinessWritable);

    await expect(business.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'X' })).rejects.toBeInstanceOf(
      ReadOnlyModeError,
    );
    await expect(business.saveInvoiceSettings({} as never)).rejects.toBeInstanceOf(ReadOnlyModeError);
    await expect(business.saveInvoiceTypeSelection({} as never)).rejects.toBeInstanceOf(ReadOnlyModeError);
    await expect(business.addCustomUnit('weight' as never, 'stone')).rejects.toBeInstanceOf(ReadOnlyModeError);
    await expect(business.reserveNextInvoiceNumber()).rejects.toBeInstanceOf(ReadOnlyModeError);
    await expect(card.saveCard({} as never)).rejects.toBeInstanceOf(ReadOnlyModeError);
    expect(await business.getProfile()).toBeNull();
  });

  it('writable (guest who never signed in, or signed in): writes go straight through', async () => {
    const guarded = guardCustomerRepository(new InMemoryCustomerRepository(), assertBusinessWritable);

    const created = await guarded.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme' });
    await guarded.update(created.id, { ...EMPTY_CUSTOMER_INPUT, name: 'Acme 2' });

    expect((await guarded.getById(created.id))?.name).toBe('Acme 2');
  });

  it('checks the lock on every call, so it follows sign-in and sign-out live', async () => {
    const guarded = guardCustomerRepository(new InMemoryCustomerRepository(), assertBusinessWritable);
    locked = true;
    await expect(guarded.create({ ...EMPTY_CUSTOMER_INPUT, name: 'A' })).rejects.toBeInstanceOf(ReadOnlyModeError);
    locked = false;
    await expect(guarded.create({ ...EMPTY_CUSTOMER_INPUT, name: 'A' })).resolves.toMatchObject({ name: 'A' });
  });

  it('keeps `this` bound to the wrapped repository', async () => {
    class Counter {
      private count = 0;
      async bump() {
        this.count += 1;
        return this.count;
      }
      async read() {
        return this.count;
      }
    }
    const guarded = guardWrites(new Counter(), ['bump'], assertBusinessWritable);
    await guarded.bump();
    const { read } = guarded;
    expect(await read()).toBe(1);
  });
});

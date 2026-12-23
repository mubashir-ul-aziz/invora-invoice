import type { BackupRepository } from '../backup/BackupRepository';
import type { BusinessRepository } from '../business/BusinessRepository';
import type { BusinessCardRepository } from '../businessCard/BusinessCardRepository';
import type { CustomerRepository } from '../customer/CustomerRepository';
import type { InvoiceRepository } from '../invoice/InvoiceRepository';
import type { ItemRepository } from '../item/ItemRepository';
import type { PaymentRepository } from '../payment/PaymentRepository';
import type { PaymentMethodRepository } from '../paymentMethod/PaymentMethodRepository';

/**
 * Read-only protection at the repository layer.
 *
 * The business stores already call `assertBusinessWritable()` before every
 * write. These wrappers enforce the same rule one level lower, on the
 * repositories the composition root (`data/container.ts`) hands out, so a
 * write that skips the stores (a screen, a service, or future code calling a
 * repository directly) is refused too. Reads pass straight through.
 *
 * A refused write returns a rejected promise and never reaches SQLite.
 * Migrations, the invoice snapshot backfill and the backup bookkeeping
 * tables run raw SQL in `db/client.ts` or use other repositories, so they are
 * not affected.
 *
 * The lists below name every write method of each business repository.
 * `businessWriteGuards.test.ts` checks every method of the SQLite
 * implementations against them, so a new write method can't be left
 * unprotected by accident.
 */

export const BUSINESS_REPOSITORY_WRITES = [
  'saveProfile',
  'saveInvoiceSettings',
  'saveInvoiceTypeSelection',
  'addCustomUnit',
  'reserveNextInvoiceNumber',
  'releaseInvoiceNumber',
] as const satisfies readonly (keyof BusinessRepository)[];

export const BUSINESS_CARD_REPOSITORY_WRITES = ['saveCard'] as const satisfies readonly (keyof BusinessCardRepository)[];

export const CUSTOMER_REPOSITORY_WRITES = ['create', 'update', 'delete'] as const satisfies readonly (keyof CustomerRepository)[];

export const ITEM_REPOSITORY_WRITES = ['create', 'update', 'delete'] as const satisfies readonly (keyof ItemRepository)[];

export const INVOICE_REPOSITORY_WRITES = ['create', 'update', 'cancel', 'delete'] as const satisfies readonly (keyof InvoiceRepository)[];

export const PAYMENT_REPOSITORY_WRITES = ['create', 'update', 'delete'] as const satisfies readonly (keyof PaymentRepository)[];

export const PAYMENT_METHOD_REPOSITORY_WRITES = ['create', 'update', 'delete', 'reorder'] as const satisfies readonly (keyof PaymentMethodRepository)[];

/** `restoreAll` replaces every business table with a backup's contents. */
export const BACKUP_REPOSITORY_WRITES = ['restoreAll'] as const satisfies readonly (keyof BackupRepository)[];

/**
 * Returns a view of `target` whose `writes` methods call `assertWritable()`
 * first. When it throws, the method returns a rejected promise and the
 * target is never called. Every other member is the target's own, bound to it.
 */
export function guardWrites<T extends object>(
  target: T,
  writes: readonly (keyof T)[],
  assertWritable: () => void,
): T {
  const guarded = new Set<PropertyKey>(writes);
  return new Proxy(target, {
    get(obj, prop) {
      const value = Reflect.get(obj, prop, obj);
      if (typeof value !== 'function') {
        return value;
      }
      if (!guarded.has(prop)) {
        return value.bind(obj);
      }
      return (...args: unknown[]) => {
        try {
          assertWritable();
        } catch (error) {
          return Promise.reject(error);
        }
        return value.apply(obj, args);
      };
    },
  });
}

export const guardBusinessRepository = (repo: BusinessRepository, assertWritable: () => void) =>
  guardWrites(repo, BUSINESS_REPOSITORY_WRITES, assertWritable);
export const guardBusinessCardRepository = (repo: BusinessCardRepository, assertWritable: () => void) =>
  guardWrites(repo, BUSINESS_CARD_REPOSITORY_WRITES, assertWritable);
export const guardCustomerRepository = (repo: CustomerRepository, assertWritable: () => void) =>
  guardWrites(repo, CUSTOMER_REPOSITORY_WRITES, assertWritable);
export const guardItemRepository = (repo: ItemRepository, assertWritable: () => void) =>
  guardWrites(repo, ITEM_REPOSITORY_WRITES, assertWritable);
export const guardInvoiceRepository = (repo: InvoiceRepository, assertWritable: () => void) =>
  guardWrites(repo, INVOICE_REPOSITORY_WRITES, assertWritable);
export const guardPaymentRepository = (repo: PaymentRepository, assertWritable: () => void) =>
  guardWrites(repo, PAYMENT_REPOSITORY_WRITES, assertWritable);
export const guardPaymentMethodRepository = (repo: PaymentMethodRepository, assertWritable: () => void) =>
  guardWrites(repo, PAYMENT_METHOD_REPOSITORY_WRITES, assertWritable);
export const guardBackupRepository = (repo: BackupRepository, assertWritable: () => void) =>
  guardWrites(repo, BACKUP_REPOSITORY_WRITES, assertWritable);

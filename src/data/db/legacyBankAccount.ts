import { LEGACY_BANK_METHOD_ID, LEGACY_BANK_PROVIDER_NAME } from '@/domain/paymentMethod/legacy';

/** The slice of the SQLite connection the copy uses, so it can be tested against Node's SQLite without a device. */
export interface LegacyBankAccountDatabase {
  getAllAsync<T>(sql: string, params: (string | number | null)[]): Promise<T[]>;
  runAsync(sql: string, params: (string | number | null)[]): Promise<unknown>;
}

/**
 * Copies the business's old single "Bank Account Number" into a Bank payment method, so new invoices keep showing
 * it after the field left the form. It becomes the default, as the number used to be printed on every invoice.
 *
 * Only runs when the number is set and the business has no payment methods yet. `business.bank_account_number` is
 * read, never changed: it stays in the database, and invoices saved before payment methods existed keep printing
 * it. The caller runs this once per database (`db/client.ts`), so deleting the copied method later doesn't bring it
 * back. Returns whether a method was created.
 */
export async function copyLegacyBankAccount(db: LegacyBankAccountDatabase, now: number = Date.now()): Promise<boolean> {
  const [business] = await db.getAllAsync<{ id: string; bank_account_number: string | null }>(
    'SELECT id, bank_account_number FROM business LIMIT 1',
    [],
  );
  const number = business?.bank_account_number?.trim();
  if (!business || !number) {
    return false;
  }
  const [{ n }] = await db.getAllAsync<{ n: number }>('SELECT count(*) AS n FROM payment_method WHERE business_id = ?', [business.id]);
  if (n > 0) {
    return false;
  }
  await db.runAsync(
    `INSERT INTO payment_method (id, business_id, type, provider_name, account_id, show_on_invoice, is_default, sort_order, created_at, updated_at)
     VALUES (?, ?, 'bank', ?, ?, 1, 1, 0, ?, ?)`,
    [LEGACY_BANK_METHOD_ID, business.id, LEGACY_BANK_PROVIDER_NAME, number, now, now],
  );
  return true;
}

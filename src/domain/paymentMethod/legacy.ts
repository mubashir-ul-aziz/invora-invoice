/**
 * The old single "Bank Account Number" field (`business.bank_account_number`) and the Bank payment method it is
 * copied into, once per database (`data/db/legacyBankAccount.ts`) and when an older backup is restored
 * (`domain/backup/validation.ts`).
 */

/** Fixed id, so the copied method is the same whichever path created it. */
export const LEGACY_BANK_METHOD_ID = 'pm_legacy_bank';

/** Provider name given to the copied method, and printed for invoices from before payment methods; the old field only held the number. */
export const LEGACY_BANK_PROVIDER_NAME = 'Bank';

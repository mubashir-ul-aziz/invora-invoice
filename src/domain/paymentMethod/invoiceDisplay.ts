import { LEGACY_BANK_PROVIDER_NAME } from './legacy';
import type { InvoicePaymentMethodSnapshot } from './snapshot';
import { getPaymentMethodType, MAX_PAYMENT_METHODS_PER_INVOICE, type PaymentMethodType } from './types';

/** One payment method as an invoice shows it (the PDF's "How to Pay" box and the read-only Invoice Detail card). */
export interface InvoicePaymentMethodDisplay {
  type: PaymentMethodType;
  providerName: string;
  accountHolder: string | null;
  /** Shown before `accountId`: "Account Number", "Wallet Number", "PayPal Email", ... */
  accountIdLabel: string;
  accountId: string | null;
  extraDetails: string | null;
  paymentLink: string | null;
  instructions: string | null;
}

/**
 * The payment methods an invoice shows, read-only. An invoice with frozen payment methods shows exactly those, as
 * they were when it was issued (kept after it is paid, and after the saved methods change). One saved before
 * payment methods existed (`frozen` null/absent) shows the business's legacy bank account number instead, from the
 * current profile, as it always did. Shared by the PDF and Invoice Detail so the two always agree.
 */
export function invoicePaymentMethodsToShow(
  frozen: InvoicePaymentMethodSnapshot[] | null | undefined,
  legacyBankAccountNumber: string | null | undefined,
): InvoicePaymentMethodDisplay[] {
  if (frozen) {
    return frozen.slice(0, MAX_PAYMENT_METHODS_PER_INVOICE).map(toPaymentMethodDisplay);
  }
  const legacyNumber = legacyBankAccountNumber?.trim();
  if (!legacyNumber) {
    return [];
  }
  return [
    {
      type: 'bank',
      providerName: LEGACY_BANK_PROVIDER_NAME,
      accountHolder: null,
      accountIdLabel: getPaymentMethodType('bank').accountIdLabel,
      accountId: legacyNumber,
      extraDetails: null,
      paymentLink: null,
      instructions: null,
    },
  ];
}

/** A saved method, or one frozen on an invoice, in the shape invoices and the details sheet show. */
export function toPaymentMethodDisplay(
  method: Pick<
    InvoicePaymentMethodSnapshot,
    'type' | 'providerName' | 'accountHolder' | 'accountId' | 'extraDetails' | 'paymentLink' | 'instructions'
  >,
): InvoicePaymentMethodDisplay {
  return {
    type: method.type,
    providerName: method.providerName,
    accountHolder: method.accountHolder,
    accountIdLabel: getPaymentMethodType(method.type).accountIdLabel,
    accountId: method.accountId,
    extraDetails: method.extraDetails,
    paymentLink: method.paymentLink,
    instructions: method.instructions,
  };
}

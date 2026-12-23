import { normalizePaymentMethodType, type PaymentMethod, type PaymentMethodType } from './types';

/**
 * One payment method as it stood when an invoice was saved — stored as a JSON array on the invoice
 * (`invoice.payment_methods_snapshot`), so editing or deleting the method later never changes an issued invoice,
 * paid or not. `id` is kept only so Edit Invoice can show which saved methods are ticked.
 */
export interface InvoicePaymentMethodSnapshot {
  id: string;
  type: PaymentMethodType;
  providerName: string;
  accountHolder: string | null;
  accountId: string | null;
  extraDetails: string | null;
  paymentLink: string | null;
  instructions: string | null;
}

export function toPaymentMethodSnapshot(method: PaymentMethod): InvoicePaymentMethodSnapshot {
  return {
    id: method.id,
    type: method.type,
    providerName: method.providerName,
    accountHolder: method.accountHolder,
    accountId: method.accountId,
    extraDetails: method.extraDetails,
    paymentLink: method.paymentLink,
    instructions: method.instructions,
  };
}

/** The chosen ids → frozen copies, in the owner's saved order. Ids that no longer exist are skipped. */
export function freezeSelectedMethods(methods: PaymentMethod[], selectedIds: string[]): InvoicePaymentMethodSnapshot[] {
  const selected = new Set(selectedIds);
  return methods.filter((method) => selected.has(method.id)).map(toPaymentMethodSnapshot);
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/**
 * Null when the column is empty (an invoice saved before payment methods existed) or damaged; the PDF then falls
 * back to the legacy bank account. Each entry is checked field by field; an entry without a provider is dropped.
 */
export function parsePaymentMethodsSnapshot(raw: string | null | undefined): InvoicePaymentMethodSnapshot[] | null {
  if (!raw) {
    return null;
  }
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) {
    return null;
  }
  const methods: InvoicePaymentMethodSnapshot[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const providerName = nullableString(record.providerName);
    if (!providerName) continue;
    methods.push({
      id: typeof record.id === 'string' ? record.id : '',
      type: normalizePaymentMethodType(typeof record.type === 'string' ? record.type : null),
      providerName,
      accountHolder: nullableString(record.accountHolder),
      accountId: nullableString(record.accountId),
      extraDetails: nullableString(record.extraDetails),
      paymentLink: nullableString(record.paymentLink),
      instructions: nullableString(record.instructions),
    });
  }
  return methods;
}

/** Null stays null ("not chosen yet / legacy"); an empty array is stored as `[]` ("chose none"). */
export function serializePaymentMethodsSnapshot(methods: InvoicePaymentMethodSnapshot[] | null | undefined): string | null {
  return methods ? JSON.stringify(methods) : null;
}

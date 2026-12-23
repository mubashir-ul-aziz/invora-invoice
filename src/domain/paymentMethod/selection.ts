import { freezeSelectedMethods, type InvoicePaymentMethodSnapshot } from './snapshot';
import { defaultSelection, MAX_PAYMENT_METHODS_PER_INVOICE, selectableMethods, type PaymentMethod } from './types';

/**
 * The ids actually ticked on Invoice Review. `draftIds` null (a new invoice the owner hasn't touched) means the
 * active methods. Otherwise only ids of methods still saved and shown on invoices count, at most three.
 */
export function effectiveSelection(methods: PaymentMethod[], draftIds: string[] | null): string[] {
  if (draftIds === null) {
    return defaultSelection(methods);
  }
  const offered = new Set(selectableMethods(methods).map((method) => method.id));
  return draftIds.filter((id) => offered.has(id)).slice(0, MAX_PAYMENT_METHODS_PER_INVOICE);
}

/**
 * Ticking or unticking one method. Returns null when the tick is refused because the invoice already shows the
 * maximum number of methods.
 */
export function toggleSelection(current: string[], id: string): string[] | null {
  if (current.includes(id)) {
    return current.filter((existing) => existing !== id);
  }
  if (current.length >= MAX_PAYMENT_METHODS_PER_INVOICE) {
    return null;
  }
  return [...current, id];
}

/**
 * What Invoice Review saves. A new invoice (create/duplicate) always freezes its ticked methods, `[]` for none.
 * An edited invoice changes only when the owner changed the ticks (`touched`); otherwise `undefined` keeps the
 * payment details it was issued with.
 */
export function paymentMethodsToSave(params: {
  mode: 'create' | 'edit' | 'duplicate' | null;
  methods: PaymentMethod[];
  draftIds: string[] | null;
  touched: boolean;
}): InvoicePaymentMethodSnapshot[] | undefined {
  if (params.mode === 'edit' && !params.touched) {
    return undefined;
  }
  return freezeSelectedMethods(params.methods, effectiveSelection(params.methods, params.draftIds));
}

import { usesSeparateTotalMeasurement } from '@/domain/invoiceType/calculators';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import type { InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { todayLocalIso } from '@/domain/shared/localDate';

import type { InvoiceDetailsFormOutput, InvoiceLineFormOutput } from './validation';
import { EMPTY_INVOICE_ITEM_INPUT, type Invoice, type InvoiceItemInput } from './types';

function has(fieldConfig: InvoiceFieldConfig, key: FieldKey): boolean {
  return fieldConfig.fields.some((field) => field.key === key);
}

/** Line (or nothing, for "adding a new one") -> flat string-based form default values. */
export function invoiceLineToFormDefaults(line: InvoiceItemInput | null) {
  const input = line ?? EMPTY_INVOICE_ITEM_INPUT;
  return {
    itemName: input.itemName,
    description: input.description ?? '',
    sku: input.sku ?? '',
    quantity: input.quantity != null ? String(input.quantity) : '',
    unit: input.unit ?? '',
    weight: input.weight != null ? String(input.weight) : '',
    weightUnit: input.weightUnit ?? '',
    length: input.length != null ? String(input.length) : '',
    width: input.width != null ? String(input.width) : '',
    height: input.height != null ? String(input.height) : '',
    lengthUnit: input.lengthUnit ?? '',
    timeUnit: input.timeUnit ?? '',
    measurementMode: input.measurementMode ?? 'calculate',
    totalMeasurement: input.totalMeasurement != null ? String(input.totalMeasurement) : '',
    priceMode: input.priceMode ?? 'unit',
    // A total-priced line has no unit price to show (it's stored as 0), so leave it blank for when the user switches back to Unit Price.
    unitPrice: input.priceMode === 'total' ? '' : String(input.unitPrice ?? 0),
    totalPrice: input.priceMode === 'total' && input.totalPrice != null ? String(input.totalPrice) : '',
    discountPercent: input.discountPercent != null ? String(input.discountPercent) : '',
    taxPercent: input.taxPercent != null ? String(input.taxPercent) : '',
  };
}

/**
 * Form defaults for a brand-new line (M-08): every number the user types opens empty — no quantity of 1, no
 * price or discount of 0 — and the hint is the input's placeholder. Units and the business's own default tax
 * rate are still prefilled; they're settings the user chose, not invented numbers.
 */
export function newInvoiceLineFormDefaults(blankLine: InvoiceItemInput) {
  return {
    ...invoiceLineToFormDefaults(blankLine),
    quantity: '',
    unitPrice: '',
    totalPrice: '',
    discountPercent: '',
  };
}

/**
 * Validated flat form output -> the shape the draft store expects.
 * `itemId` isn't a form field (it's fixed once a line is created from a
 * catalog item, or null for a manual line) so it's threaded through
 * separately rather than editable; `fieldConfig` nulls out any field that
 * isn't part of the invoice's resolved field set, so a value typed before
 * switching a field off can never linger in storage.
 */
export function formValuesToInvoiceLineInput(
  values: Omit<InvoiceLineFormOutput, 'measurementMode' | 'totalMeasurement'> &
    Partial<Pick<InvoiceLineFormOutput, 'measurementMode' | 'totalMeasurement'>>,
  itemId: string | null,
  fieldConfig: InvoiceFieldConfig,
): InvoiceItemInput {
  const measurementMode = values.measurementMode ?? 'calculate';
  return {
    itemId,
    pricingMethodId: fieldConfig.invoiceTypeId,
    itemName: values.itemName,
    description: has(fieldConfig, 'description') ? values.description : null,
    sku: has(fieldConfig, 'sku') ? values.sku : null,
    // Never default a cleared quantity to 1 — the per-method schema requires it
    // whenever the field is shown (BUG-05), so whatever was validated is kept.
    quantity: has(fieldConfig, 'quantity') ? values.quantity : null,
    unit: has(fieldConfig, 'unit') ? values.unit : null,
    weight: has(fieldConfig, 'weight') ? values.weight : null,
    weightUnit: has(fieldConfig, 'weightUnit') ? values.weightUnit : null,
    length: has(fieldConfig, 'length') ? values.length : null,
    width: has(fieldConfig, 'width') ? values.width : null,
    height: has(fieldConfig, 'height') ? values.height : null,
    lengthUnit: has(fieldConfig, 'lengthUnit') ? values.lengthUnit : null,
    timeUnit: has(fieldConfig, 'timeUnit') ? values.timeUnit : null,
    measurementMode,
    // Only an AREA/VOLUME line in Enter Total mode has a separate total; every
    // other line's total is its own single measurement input, already kept above.
    // (Calculate-mode inputs typed earlier stay above too, for switching back —
    // they are never priced or shown while the line is in Enter Total mode.)
    totalMeasurement:
      measurementMode === 'total' && usesSeparateTotalMeasurement(fieldConfig.invoiceTypeId)
        ? (values.totalMeasurement ?? null)
        : null,
    priceMode: values.priceMode,
    // Only the active mode's price is kept — the other is zeroed/nulled so it can never linger and be misread later.
    unitPrice: values.priceMode === 'total' ? 0 : (values.unitPrice ?? 0),
    totalPrice: values.priceMode === 'total' ? (values.totalPrice ?? 0) : null,
    // An empty discount means "no discount" — not set, so stored as null rather than an invented 0 (M-08).
    discountPercent: has(fieldConfig, 'discount') ? values.discountPercent : null,
    taxPercent: has(fieldConfig, 'tax') ? values.taxPercent : null,
  };
}

/** Today as a local `YYYY-MM-DD` string — the default issue date for a new invoice. */
export function todayIsoDate(): string {
  return todayLocalIso();
}

/** Adds `days` to an ISO calendar date — used to prefill a new invoice's due date from the business's default payment terms (Phase 2). */
export function addDaysIso(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Invoice (or nothing, for "creating new") -> flat string-based form default values for the Review step. */
export function invoiceToDetailsFormDefaults(invoice: Pick<Invoice, 'issueDate' | 'dueDate' | 'notes' | 'terms'> | null) {
  return {
    issueDate: invoice?.issueDate ?? todayIsoDate(),
    dueDate: invoice?.dueDate ?? '',
    notes: invoice?.notes ?? '',
    terms: invoice?.terms ?? '',
  };
}

export function formValuesToInvoiceDetails(values: InvoiceDetailsFormOutput) {
  return {
    issueDate: values.issueDate,
    dueDate: values.dueDate,
    notes: values.notes,
    terms: values.terms,
  };
}

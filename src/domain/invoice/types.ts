import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';

import type { InvoicePaymentMethodSnapshot } from '@/domain/paymentMethod/snapshot';

import type { InvoiceBusinessSnapshot, InvoiceCustomerSnapshot } from './partySnapshot';

/**
 * How one line is priced — chosen per line, independent of the invoice's
 * (single) Pricing Method:
 *
 * - `'unit'`: `calculated quantity × unitPrice` (the original behaviour).
 * - `'total'`: the user enters the whole price of the line (`totalPrice`) and
 *   it is used as the line subtotal as-is — never multiplied by the quantity.
 *
 * Absent on a line (every record that predates this field) reads as `'unit'`.
 */
export type PriceMode = 'unit' | 'total';

export const PRICE_MODE_OPTIONS: { value: PriceMode; label: string }[] = [
  { value: 'unit', label: 'Unit Price' },
  { value: 'total', label: 'Total Item Price' },
];

/** Normalizes a raw persisted value into a valid `PriceMode` — anything unrecognised (or a pre-feature row) is `'unit'`. */
export function normalizePriceMode(value: string | null | undefined): PriceMode {
  return value === 'total' ? 'total' : 'unit';
}

/**
 * How one line's billable measurement is entered — chosen per line, and
 * independent of `PriceMode`:
 *
 * - `'calculate'`: the pricing method's own inputs and formula (e.g. AREA's
 *   length × width). The original behaviour.
 * - `'total'`: the user enters the final billable measurement directly (e.g.
 *   "144 m²"). For AREA/VOLUME that value lives in `totalMeasurement`; every
 *   other method already has a single measurement input, which is reused
 *   as-is (see `usesSeparateTotalMeasurement`).
 *
 * Absent on a line (every record that predates this field) reads as `'calculate'`.
 */
export type MeasurementMode = 'calculate' | 'total';

export const MEASUREMENT_MODE_OPTIONS: { value: MeasurementMode; label: string }[] = [
  { value: 'calculate', label: 'Calculate' },
  { value: 'total', label: 'Enter Total' },
];

/** Normalizes a raw persisted value into a valid `MeasurementMode` — anything unrecognised (or a pre-feature row) is `'calculate'`. */
export function normalizeMeasurementMode(value: string | null | undefined): MeasurementMode {
  return value === 'total' ? 'total' : 'calculate';
}

/**
 * A **frozen historical record** of one invoice line, copied from an `Item`
 * (or typed manually) at the moment it was added to the invoice — see the
 * "IMPORTANT SNAPSHOT RULE" in `MVP_BUILD_PLAN.md` §6.2. `itemId` is kept
 * only so the UI *could* offer "view current catalog item"; nothing here is
 * ever re-read from the `Item` table to redraw an existing invoice, and
 * renaming/re-pricing/deleting that catalog item must never change this row.
 *
 * `subtotal`/`discountAmount`/`taxAmount`/`lineTotal` are computed exactly
 * once, via `domain/invoice/calculations.ts`'s `calculateLineTotal`, at the
 * moment this line is saved — and stored, not recomputed on every read. That
 * way a future change to the calculation formula can never silently rewrite
 * the numbers on an invoice that already exists.
 */
export interface InvoiceItemSnapshot {
  id: string;
  /** The catalog item this was copied from, or null for a manually-typed line. Never used to look up "current" data. */
  itemId: string | null;
  /**
   * Snapshot of the invoice's own pricing method at the moment this line was
   * saved (§22/§24 of the brief). Every line the app produces always
   * matches its parent invoice's `Invoice.invoiceTypeId` — this column
   * exists so that invariant is stored and checkable (`assertLinesMatchPricingMethod`
   * in `integrity.ts`) rather than only assumed. Optional so every call site
   * that predates this field (including existing tests) keeps compiling
   * without change; when absent it's treated as "inherits the invoice's own
   * method" rather than a mismatch.
   */
  pricingMethodId?: InvoiceTypeId;
  itemName: string;
  description: string | null;
  sku: string | null;
  /** Null when "Quantity" isn't part of the invoice's selected field set. */
  quantity: number | null;
  unit: string | null;
  weight: number | null;
  /**
   * Unit the `weight` value is in (`WeightUnit` — kg/g/lb/oz), null unless
   * the WEIGHT method is in use. Optional (like `pricingMethodId` above) so
   * every existing call site/fixture that predates this field keeps
   * compiling unchanged; absent is treated the same as `null`.
   */
  weightUnit?: string | null;
  length: number | null;
  width: number | null;
  height: number | null;
  /** Unit the `length`/`width`/`height` values are in (`LengthUnit` — m/cm/mm/ft/in/yd), null unless LENGTH/AREA/VOLUME is in use. Optional, same reasoning as `weightUnit`. */
  lengthUnit?: string | null;
  /** Unit `quantity` is in when it's being used as a duration (`TimeUnit` — minute/hour/day), null unless the TIME method is in use. Optional, same reasoning as `weightUnit`. */
  timeUnit?: string | null;
  /** Optional, same reasoning as `weightUnit`: absent means `'calculate'` (see `MeasurementMode`). */
  measurementMode?: MeasurementMode;
  /**
   * The directly-entered billable measurement — set only for an AREA/VOLUME
   * line in `'total'` measurement mode (e.g. `144` for "144 m²", in
   * `lengthUnit`²/³), null otherwise. Any length/width/height kept on such a
   * line are the user's earlier Calculate-mode inputs, preserved for
   * switching back, and never priced or displayed.
   */
  totalMeasurement?: number | null;
  /** Optional, same reasoning as `weightUnit`: absent means `'unit'` (see `PriceMode`). */
  priceMode?: PriceMode;
  /** Price per billable unit. Meaningful only when `priceMode` is `'unit'`; always `0` for a `'total'` line. */
  unitPrice: number;
  /**
   * The Total Item Price the user entered — set only when `priceMode` is
   * `'total'`, null otherwise. It is the line's pre-discount/pre-tax amount:
   * once saved it is persisted as the line's `subtotal` (no separate column),
   * and read back from there.
   */
  totalPrice?: number | null;
  /** Percentage (0–100); null = no discount on this line, or the field isn't in use. */
  discountPercent: number | null;
  /** Percentage (0–100); null = no tax on this line, or the field isn't in use. */
  taxPercent: number | null;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
}

/** What the line-item editor collects; the four calculated fields are filled in at save time. */
export type InvoiceItemInput = Omit<
  InvoiceItemSnapshot,
  'id' | 'subtotal' | 'discountAmount' | 'taxAmount' | 'lineTotal'
>;

export const EMPTY_INVOICE_ITEM_INPUT: InvoiceItemInput = {
  itemId: null,
  itemName: '',
  description: null,
  sku: null,
  quantity: 1,
  unit: null,
  weight: null,
  weightUnit: null,
  length: null,
  width: null,
  height: null,
  lengthUnit: null,
  timeUnit: null,
  measurementMode: 'calculate',
  totalMeasurement: null,
  priceMode: 'unit',
  unitPrice: 0,
  totalPrice: null,
  discountPercent: null,
  taxPercent: null,
};

/**
 * `Invoice` itself has **no stored status/balance field** — same rule as
 * `Customer` (`MVP_BUILD_PLAN.md` §6.3). Paid/partial/unpaid/overdue is
 * always computed from the invoice's own total, its due date, and however
 * much has been paid against it (see `domain/invoice/status.ts`); the amount
 * paid comes from `data/paymentTotals/` (honest zero until Phase 7 builds
 * real `Payment` records) — never a mutable column on this table.
 *
 * `customerName` is a light, additive snapshot (not strictly required by the
 * brief, which only mandates snapshotting *items*) so Invoice List/Detail
 * can render the "bill to" name without a join, and so it keeps its
 * historical name if the customer contact is later renamed — the same
 * reasoning as the item snapshot rule, applied narrowly to the one customer
 * field that's actually displayed inline.
 */
export interface Invoice {
  id: string;
  /** Formatted once at creation from the business's prefix + next number (see `numbering.ts`) and never reassigned. */
  invoiceNumber: string;
  customerId: string;
  /** Snapshot of the customer's name at invoice-creation time. */
  customerName: string;
  /**
   * Which field set this invoice's line items follow (General/Quantity/
   * Weight/Dimension/Custom — the Phase 3 registry). Chosen once when the
   * invoice is created and fixed afterwards, since changing it could orphan
   * already-entered line fields.
   */
  invoiceTypeId: InvoiceTypeId;
  /** ISO calendar date, `YYYY-MM-DD`. */
  issueDate: string;
  /** ISO calendar date, `YYYY-MM-DD`, or null = no due date set. */
  dueDate: string | null;
  notes: string | null;
  terms: string | null;
  /**
   * 3-letter currency code (e.g. `"EUR"`) every amount on this invoice is
   * in — snapshotted from `BusinessProfile.currency` when the invoice is
   * created and never changed afterwards, so switching the business's
   * currency later can't relabel an already-issued invoice. Optional/null
   * only for invoices saved before this field existed (and fixtures that
   * predate it); display code falls back to the business currency then.
   */
  currency?: string | null;
  /** Seller details frozen at creation (see `partySnapshot.ts`). Null until backfilled, or when no business existed yet; the PDF then uses the current profile. */
  businessSnapshot?: InvoiceBusinessSnapshot | null;
  /** Buyer details frozen at creation. Null until backfilled; the PDF then uses the current customer record. */
  customerSnapshot?: InvoiceCustomerSnapshot | null;
  /** The custom-field selection frozen at creation. Only set on `custom` invoices. */
  customFieldKeys?: FieldKey[] | null;
  /**
   * The payment methods (up to 3) printed in the PDF's "How to Pay" box, frozen when the invoice was saved, and kept
   * after it is paid. Null/absent = saved before payment methods existed: the PDF shows the legacy bank account
   * number instead. `[]` = the owner chose none.
   */
  paymentMethods?: InvoicePaymentMethodSnapshot[] | null;
  /**
   * When the invoice was cancelled/voided (ISO timestamp), or null/absent for
   * an active invoice. A cancelled invoice is kept — number, lines and payment
   * history unchanged — but it no longer counts toward sales, outstanding or
   * overdue, can't be edited and takes no new payments. Cancelling never
   * refunds payments already recorded.
   */
  cancelledAt?: string | null;
  items: InvoiceItemSnapshot[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Fields collected across the Create Invoice flow (Customer → Items →
 * Review). `invoiceNumber` is deliberately absent — it's reserved by
 * `BusinessRepository.reserveNextInvoiceNumber()` and supplied by the
 * `InvoiceRepository` implementation, never typed by the user, so a
 * duplicate/blank number can never be submitted from a screen.
 */
export interface InvoiceInput {
  customerId: string;
  customerName: string;
  invoiceTypeId: InvoiceTypeId;
  issueDate: string;
  dueDate: string | null;
  notes: string | null;
  terms: string | null;
  /** Omitted by the Create Invoice flow — `invoiceStore.create()` fills it in from the business's current currency. */
  currency?: string | null;
  /** Filled in by `invoiceStore.create()`. */
  businessSnapshot?: InvoiceBusinessSnapshot | null;
  customerSnapshot?: InvoiceCustomerSnapshot | null;
  /** Filled in by `invoiceStore.create()`. */
  customFieldKeys?: FieldKey[] | null;
  /** The chosen payment methods, already frozen (`freezeSelectedMethods`). Absent = none chosen (stored as `[]`). */
  paymentMethods?: InvoicePaymentMethodSnapshot[] | null;
  items: InvoiceItemInput[];
}

/**
 * What Edit Invoice is allowed to change: dates, notes, terms, items, and the payment methods shown. The customer
 * and invoice type are fixed at creation — see the doc comments on `Invoice.customerId`/`invoiceTypeId` above — so
 * this intentionally excludes them rather than accepting-and-ignoring them. `paymentMethods` left out (or null)
 * keeps the invoice's frozen ones exactly as they are.
 */
export type InvoiceUpdateInput = Pick<InvoiceInput, 'issueDate' | 'dueDate' | 'notes' | 'terms' | 'items' | 'paymentMethods'>;

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'overdue' | 'cancelled' | 'free';

/** Search + filter criteria for the Invoice List screen. */
export interface InvoiceFilter {
  /** Matched against invoice number and customer name (case-insensitive substring). */
  searchText: string;
  /** `'all'` (default) means no status filter applied. */
  status: InvoiceStatus | 'all';
  /** When set, restricts the list to one customer's invoices (used by Customer History). */
  customerId?: string;
}

export const EMPTY_INVOICE_FILTER: InvoiceFilter = { searchText: '', status: 'all' };

/** Strips a frozen snapshot's calculated fields back down to editable input — used when Edit/Duplicate Invoice loads an existing line back into the draft. */
export function invoiceItemInputFromSnapshot(snapshot: InvoiceItemSnapshot): InvoiceItemInput {
  const { id: _id, subtotal: _subtotal, discountAmount: _discountAmount, taxAmount: _taxAmount, lineTotal: _lineTotal, ...input } = snapshot;
  return input;
}

export type { FieldKey };

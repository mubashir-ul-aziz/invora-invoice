import { formatUnitPrice } from '@/domain/business/currency';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import { formatMeasure } from '@/domain/shared/numberDisplay';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import { billableUnit, describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { getInvoiceTypeDefinition, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import type { InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { LENGTH_UNITS, WEIGHT_UNITS } from '@/domain/invoiceType/units';

import { formatDiscount, formatMoney } from './money';

export interface PdfItemColumn {
  key: FieldKey | 'measurement' | 'total';
  label: string;
  align: 'left' | 'right';
  render: (item: InvoiceItemSnapshot, currency: string) => string;
  /** Optional small second line under the cell's value, e.g. "Total price" under a Total Item Price line's amount. */
  renderNote?: (item: InvoiceItemSnapshot) => string | null;
  /**
   * Whether this line actually carries a value for the column. A column no
   * line has a value for is left out of the PDF (`getPdfItemColumnsForItems`).
   * Absent: the rendered value isn't blank or "—".
   */
  hasValue?: (item: InvoiceItemSnapshot) => boolean;
  /**
   * Free text (SKU, unit, a measurement formula) that may wrap onto a second
   * line, so the PDF caps its width instead of letting one long value take
   * the Item column's room. Amounts and plain numbers don't set this: they
   * get the width their longest value needs (see `columnWidths.ts`).
   */
  wraps?: boolean;
}

/** Appends a unit suffix to a formatted measurement, e.g. `withUnit('25', 'kg') === '25 kg'` — `''` when there's nothing to show yet. */
function withUnit(value: number | null, unit: string | null | undefined): string {
  if (value == null) return '';
  return unit ? `${formatMeasure(value)} ${unit}` : formatMeasure(value);
}

/**
 * PDF columns for every catalog field *except* the three bare unit-selector
 * fields (`weightUnit`/`lengthUnit`/`timeUnit`) — a unit is rendered as a
 * suffix on its own measurement's cell (`withUnit`, e.g. "25 kg") rather
 * than as a redundant column of its own.
 */
const OPTIONAL_COLUMNS: Record<
  Exclude<FieldKey, 'itemName' | 'description' | 'unitPrice' | 'weightUnit' | 'lengthUnit' | 'timeUnit'>,
  PdfItemColumn
> = {
  sku: { key: 'sku', label: 'SKU', align: 'left', render: (item) => item.sku ?? '', wraps: true },
  quantity: {
    key: 'quantity',
    label: 'Qty',
    align: 'right',
    render: (item) => `${formatMeasure(item.quantity ?? 1)}${item.timeUnit ? ` ${item.timeUnit}` : ''}`,
    hasValue: (item) => item.quantity != null,
  },
  unit: { key: 'unit', label: 'Unit', align: 'left', render: (item) => item.unit ?? '', wraps: true },
  weight: {
    key: 'weight',
    label: 'Weight',
    align: 'right',
    render: (item) => withUnit(item.weight, item.weightUnit),
  },
  length: {
    key: 'length',
    label: 'Length',
    align: 'right',
    render: (item) => withUnit(item.length, item.lengthUnit),
  },
  width: {
    key: 'width',
    label: 'Width',
    align: 'right',
    render: (item) => withUnit(item.width, item.lengthUnit),
  },
  height: {
    key: 'height',
    label: 'Height',
    align: 'right',
    render: (item) => withUnit(item.height, item.lengthUnit),
  },
  discount: {
    key: 'discount',
    label: 'Discount',
    align: 'right',
    render: (item, currency) => (item.discountAmount ? formatDiscount(item.discountAmount, currency) : '—'),
  },
  tax: {
    key: 'tax',
    label: 'Tax',
    align: 'right',
    render: (item, currency) => (item.taxAmount ? formatMoney(item.taxAmount, currency) : '—'),
  },
};

const ITEM_NAME_COLUMN: PdfItemColumn = {
  key: 'itemName',
  label: 'Item',
  align: 'left',
  render: (item) => item.itemName,
};

/** Printed under the amount in the Unit price column of a Total Item Price line: its Total is the entered price, not quantity × price. */
export const TOTAL_PRICE_LABEL = 'Total price';

const UNIT_PRICE_COLUMN: PdfItemColumn = {
  key: 'unitPrice',
  label: 'Unit price',
  align: 'right',
  // A Total Item Price line has no unit price (stored as 0). Printing "$0.00" would mislead (QA BUG-07), and a bare
  // "Total price" label hid what the line was charged: show the entered price, with a "Total price" note under it.
  render: (item, currency) =>
    item.priceMode === 'total'
      ? formatUnitPrice(item.totalPrice ?? item.subtotal, currency)
      : formatUnitPrice(item.unitPrice, currency),
  renderNote: (item) => (item.priceMode === 'total' ? TOTAL_PRICE_LABEL : null),
};

const TOTAL_COLUMN: PdfItemColumn = {
  key: 'total',
  label: 'Total',
  align: 'right',
  render: (item, currency) => formatMoney(item.lineTotal, currency),
};

/**
 * Turns a resolved `InvoiceFieldConfig` (any pricing method — see
 * `domain/invoiceType/types.ts`) into the concrete list of PDF
 * table columns to render, in the field catalog's canonical order. Item Name
 * and Unit Price always appear (they're `alwaysIncluded` in the catalog);
 * Weight/Length/Width/Height/SKU/Quantity/Unit/Discount/Tax only appear when
 * that invoice's own field set actually includes them — this is the "Weight
 * when applicable" / "Dimensions when applicable" requirement, driven by the
 * same registry the invoice-entry screens already use (no second, hard-coded
 * "which columns does this invoice type show" list). `Description` is
 * rendered as a sub-line under the item name (see `renderInvoiceHtml.ts`)
 * rather than its own column, and `Total` is always appended last — neither
 * is a selectable field in the catalog, they're structural to every invoice
 * line. AREA/VOLUME invoices show their dimensions in one Area/Volume
 * measurement column (see `measurementColumn`) rather than separate
 * Length/Width/Height columns.
 *
 * For a real invoice use `getPdfItemColumnsForItems`, which also drops the
 * columns none of its lines filled in.
 */
export function getPdfItemColumns(fieldConfig: InvoiceFieldConfig): PdfItemColumn[] {
  const keys = new Set(fieldConfig.fields.map((field) => field.key));
  const { calculationKind } = getInvoiceTypeDefinition(fieldConfig.invoiceTypeId);
  const measuredBySize = calculationKind === 'area' || calculationKind === 'volume';
  const optional = (Object.keys(OPTIONAL_COLUMNS) as (keyof typeof OPTIONAL_COLUMNS)[])
    .filter((key) => keys.has(key))
    // AREA/VOLUME: the dimensions are shown inside the one Measurement column below.
    .filter((key) => !(measuredBySize && DIMENSION_KEYS.includes(key)))
    .map((key) => OPTIONAL_COLUMNS[key]);
  if (measuredBySize) {
    const measurement = measurementColumn(fieldConfig.invoiceTypeId, calculationKind === 'area' ? 'Area' : 'Volume');
    const afterSku = optional.findIndex((column) => column.key !== 'sku');
    optional.splice(afterSku === -1 ? optional.length : afterSku, 0, measurement);
  }
  return [ITEM_NAME_COLUMN, ...optional, UNIT_PRICE_COLUMN, TOTAL_COLUMN];
}

const DIMENSION_KEYS: string[] = ['length', 'width', 'height'];

/**
 * AREA/VOLUME's single measurement column — the line's own measurement
 * description (`describeLineMeasurement`, the same one every app screen
 * shows): "12 m × 12 m = 144 m²" for a calculated line, just "144 m²" for a
 * directly-entered total. One column instead of separate Length/Width/Height
 * columns, so a directly-entered line never shows empty, stale or invented
 * dimensions, and a calculated one shows its result, not just its inputs.
 */
function measurementColumn(invoiceTypeId: InvoiceFieldConfig['invoiceTypeId'], label: string): PdfItemColumn {
  return {
    key: 'measurement',
    label,
    align: 'right',
    render: (item) => describeLineMeasurement(item.pricingMethodId ?? invoiceTypeId, item) ?? '',
    wraps: true,
  };
}

/** Columns every line item has, so they're printed even when blank. */
const ALWAYS_SHOWN_KEYS = new Set<PdfItemColumn['key']>(['itemName', 'unitPrice', 'total']);

/** Whether `item` carries a value for `column` — its own `hasValue`, else a rendered value that isn't blank or "—". */
function columnHasValue(column: PdfItemColumn, item: InvoiceItemSnapshot, currency: string): boolean {
  if (column.hasValue) return column.hasValue(item);
  const value = column.render(item, currency).trim();
  return value !== '' && value !== '—';
}

const WEIGHT_UNIT_VALUES = new Set(WEIGHT_UNITS.map((unit) => unit.value.toLowerCase()));
const LENGTH_UNIT_VALUES = new Set(LENGTH_UNITS.map((unit) => unit.value.toLowerCase()));

/**
 * Any unit may be picked on any measurement field (`buildUnitDropdownSections`), so a Length line can be "458 kg".
 * Such a column is headed "Measure" rather than a "Length"/"Weight" header its own values contradict.
 */
function withMeasureLabel(column: PdfItemColumn, items: InvoiceItemSnapshot[]): PdfItemColumn {
  const outsideFamily = (value: number | null, unit: string | null | undefined, family: Set<string>) =>
    value != null && !!unit && !family.has(unit.trim().toLowerCase());
  let mixed = false;
  if (column.key === 'weight') {
    mixed = items.some((item) => outsideFamily(item.weight, item.weightUnit, WEIGHT_UNIT_VALUES));
  } else if (column.key === 'length') {
    mixed = items.some((item) => outsideFamily(item.length, item.lengthUnit, LENGTH_UNIT_VALUES));
  }
  return mixed ? { ...column, label: 'Measure' } : column;
}

/**
 * The per-field columns one actual invoice has: `getPdfItemColumns` for its pricing method, minus every optional
 * column no line has a value for (e.g. no line has a SKU, a discount or tax). Item, Unit price and Total are always
 * kept. The in-app PDF preview prints these as its columns; the generated PDF prints only `PDF_ITEM_TABLE_COLUMNS`
 * and puts these fields' values inside its Item cell (`getPdfItemDetailLines`).
 */
export function getPdfItemColumnsForItems(
  fieldConfig: InvoiceFieldConfig,
  items: InvoiceItemSnapshot[],
  currency: string,
): PdfItemColumn[] {
  return getPdfItemColumns(fieldConfig)
    .filter((column) => ALWAYS_SHOWN_KEYS.has(column.key) || items.some((item) => columnHasValue(column, item, currency)))
    .map((column) => withMeasureLabel(column, items));
}

/** One column of the generated PDF's line-items table. */
export interface PdfTableColumn {
  key: 'serial' | 'itemName' | 'rate' | 'amount';
  label: string;
  align: 'left' | 'center' | 'right';
  /** The cell's (first-line) text for the line printed at position `index` (0-based). */
  render: (item: InvoiceItemSnapshot, currency: string, index: number) => string;
  /** Optional small second line under the value, e.g. "Total price" under a Total Item Price line's rate. */
  renderNote?: (item: InvoiceItemSnapshot) => string | null;
  /**
   * Optional unit printed after the value on the same line ("/ m²" after "$10.00"), allowed to move to the next line
   * on its own if the column is too narrow. `invoiceTypeId` is the invoice's pricing method, for lines saved
   * before snapshots carried their own.
   */
  renderUnit?: (item: InvoiceItemSnapshot, invoiceTypeId: InvoiceTypeId) => string | null;
}

/**
 * What one unit price buys, after the Rate: "/ m²" (Area), "/ m³" (Volume), "/ kg", "/ m", "/ hour", "/ pcs" — the
 * line's billable unit (`billableUnit`). None for a Total Item Price line (its rate is the whole line's price) or a
 * line without a unit.
 */
export function rateUnit(item: InvoiceItemSnapshot, invoiceTypeId: InvoiceTypeId): string | null {
  if (item.priceMode === 'total') return null;
  const unit = billableUnit(item.pricingMethodId ?? invoiceTypeId, item);
  return unit ? `/ ${unit}` : null;
}

/** A Rate cell's whole text on one line: "$10.00 / m²", or just "$10.00". */
export function rateText(item: InvoiceItemSnapshot, currency: string, invoiceTypeId: InvoiceTypeId): string {
  const unit = rateUnit(item, invoiceTypeId);
  const price = UNIT_PRICE_COLUMN.render(item, currency);
  return unit ? `${price} ${unit}` : price;
}

/**
 * The generated PDF's line-items table: always exactly #, Item, Rate, Amount, for every invoice type and both price
 * modes. Every other field (SKU, Qty, measurements, Discount, Tax) is printed inside the Item cell instead — see
 * `getPdfItemDetailLines`.
 */
export const PDF_ITEM_TABLE_COLUMNS: readonly PdfTableColumn[] = [
  // One table for the whole invoice, so the numbering carries on across pages.
  { key: 'serial', label: '#', align: 'center', render: (_item, _currency, index) => String(index + 1) },
  { key: 'itemName', label: 'Item', align: 'left', render: (item) => item.itemName },
  {
    key: 'rate',
    label: 'Rate',
    align: 'right',
    render: UNIT_PRICE_COLUMN.render,
    renderNote: UNIT_PRICE_COLUMN.renderNote,
    renderUnit: rateUnit,
  },
  { key: 'amount', label: 'Amount', align: 'right', render: TOTAL_COLUMN.render },
];

/** Field columns that are not printed on the Item cell's measurement line (they have a column or a line of their own). */
const NOT_ON_MEASUREMENT_LINE = new Set<PdfItemColumn['key']>(['itemName', 'unitPrice', 'total', 'discount', 'tax']);

/** Single-value measurement fields: entered as is, so printed "Label: value unit", never with "=". */
const ENTERED_MEASUREMENT_KEYS = new Set<PdfItemColumn['key']>(['quantity', 'weight', 'length', 'width', 'height']);

/**
 * One field's part of the Item cell's measurement line. "=" appears only where a formula is applied:
 * - AREA/VOLUME calculated from its dimensions: "Area: 3.5 × 2.25 = 7.875 m²" — the inputs without units, the
 *   exact result from `describeLineMeasurement`;
 * - a directly entered AREA/VOLUME total, and every other measurement: the value and unit only —
 *   "Area: 7.875 m²", "Weight: 25 kg", "Qty: 5 hour", "Measure: 458 kg", "Qty: 5";
 * - SKU and Unit are not measurements: "SKU ABC-12", "Unit pcs".
 */
function measurementPart(column: PdfItemColumn, item: InvoiceItemSnapshot, currency: string): string {
  const value = column.render(item, currency);
  if (column.key === 'measurement') {
    const separator = value.lastIndexOf(' = ');
    if (separator === -1) return `${column.label}: ${value}`;
    // "3.5 m × 2.25 m = 7.875 m²": one input per "×"-separated factor, in length, width, height order.
    const factorCount = value.slice(0, separator).split(' × ').length;
    const inputs = [item.length, item.width, item.height].slice(0, factorCount).map((input) => formatMeasure(input ?? 0));
    return `${column.label}: ${inputs.join(' × ')} = ${value.slice(separator + 3)}`;
  }
  return ENTERED_MEASUREMENT_KEYS.has(column.key) ? `${column.label}: ${value}` : `${column.label} ${value}`;
}

/** "Discount (20%)" — just "Discount" when the line has no percentage. */
function withPercent(label: string, percent: number | null): string {
  return percent != null ? `${label} (${formatMeasure(percent)}%)` : label;
}

/** "Discount (20%) -$7.88 · Tax (10%) +$14.17": only the parts the line has; '' when it has neither. */
function discountTaxLine(item: InvoiceItemSnapshot, currency: string): string {
  const parts: string[] = [];
  if (item.discountAmount) parts.push(`${withPercent('Discount', item.discountPercent)} ${formatDiscount(item.discountAmount, currency)}`);
  if (item.taxAmount) parts.push(`${withPercent('Tax', item.taxPercent)} +${formatMoney(item.taxAmount, currency)}`);
  return parts.join(' · ');
}

/**
 * The lines printed under the item name in the PDF's Item cell, in order, each only when it has a value:
 * 1. the description (when the invoice type has a description field);
 * 2. the measurement line — every field the line has, joined with " · ", each measurement as
 *    "Label: value", with "=" only where a formula is applied ("Area: 3.5 × 2.25 = 7.875 m²",
 *    "SKU ABC-12 · Weight: 25 kg"); see `measurementPart`;
 * 3. the Discount/Tax line.
 *
 * Returns a function of the line, so the invoice-wide work (which fields apply, the "Measure" label) is done once.
 */
export function getPdfItemDetailLines(
  fieldConfig: InvoiceFieldConfig,
  items: InvoiceItemSnapshot[],
  currency: string,
): (item: InvoiceItemSnapshot) => string[] {
  const hasDescriptionField = fieldConfig.fields.some((field) => field.key === 'description');
  const fieldColumns = getPdfItemColumnsForItems(fieldConfig, items, currency).filter(
    (column) => !NOT_ON_MEASUREMENT_LINE.has(column.key),
  );
  return (item) => {
    const lines: string[] = [];
    if (hasDescriptionField && item.description) lines.push(item.description);
    const measurement = fieldColumns
      .filter((column) => columnHasValue(column, item, currency))
      .map((column) => measurementPart(column, item, currency))
      .join(' · ');
    if (measurement) lines.push(measurement);
    const adjustments = discountTaxLine(item, currency);
    if (adjustments) lines.push(adjustments);
    return lines;
  };
}

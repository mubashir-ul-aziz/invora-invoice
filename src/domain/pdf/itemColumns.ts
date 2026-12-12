import { formatUnitPrice } from '@/domain/business/currency';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import { formatMeasure } from '@/domain/shared/numberDisplay';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { getInvoiceTypeDefinition } from '@/domain/invoiceType/invoiceTypeRegistry';
import type { InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { LENGTH_UNITS, WEIGHT_UNITS } from '@/domain/invoiceType/units';

import { formatMoney } from './money';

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
    render: (item, currency) => (item.discountAmount ? `-${formatMoney(item.discountAmount, currency)}` : '—'),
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
  // A unit price keeps its up-to-4 decimals so the printed line multiplies out to its total (QA BUG-03).
  render: (item, currency) =>
    item.priceMode === 'total'
      ? formatMoney(item.totalPrice ?? item.subtotal, currency)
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
 * The columns one actual invoice prints: `getPdfItemColumns` for its pricing method, minus every optional column
 * no line has a value for (e.g. no line has a SKU, a discount or tax), so the Item column gets that room. Item,
 * Unit price and Total are always kept.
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

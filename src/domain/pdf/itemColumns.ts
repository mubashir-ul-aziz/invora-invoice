import { formatUnitPrice } from '@/domain/business/currency';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import { formatMeasure } from '@/domain/shared/numberDisplay';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { getInvoiceTypeDefinition } from '@/domain/invoiceType/invoiceTypeRegistry';
import type { InvoiceFieldConfig } from '@/domain/invoiceType/types';

import { formatMoney } from './money';

export interface PdfItemColumn {
  key: FieldKey | 'measurement' | 'total';
  label: string;
  align: 'left' | 'right';
  render: (item: InvoiceItemSnapshot, currency: string) => string;
  /**
   * Relative width weight for the PDF's item table (a `<colgroup>` percentage
   * is `weight / sum(all present columns' weights)` — see `renderInvoiceHtml`).
   * Weights, not fixed pixel widths, are what let the table always fit the
   * page regardless of how many optional columns a given invoice type turns
   * on: Item Name stays the widest (it also carries the description
   * sub-line), price/total columns get slightly more room for currency
   * strings, and compact columns (Qty/Unit) stay narrow.
   */
  width: number;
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
  sku: { key: 'sku', label: 'SKU', align: 'left', render: (item) => item.sku ?? '', width: 1.1 },
  quantity: {
    key: 'quantity',
    label: 'Qty',
    align: 'right',
    render: (item) => `${formatMeasure(item.quantity ?? 1)}${item.timeUnit ? ` ${item.timeUnit}` : ''}`,
    width: 0.8,
  },
  unit: { key: 'unit', label: 'Unit', align: 'left', render: (item) => item.unit ?? '', width: 0.7 },
  weight: {
    key: 'weight',
    label: 'Weight',
    align: 'right',
    render: (item) => withUnit(item.weight, item.weightUnit),
    width: 0.9,
  },
  length: {
    key: 'length',
    label: 'Length',
    align: 'right',
    render: (item) => withUnit(item.length, item.lengthUnit),
    width: 0.9,
  },
  width: {
    key: 'width',
    label: 'Width',
    align: 'right',
    render: (item) => withUnit(item.width, item.lengthUnit),
    width: 0.9,
  },
  height: {
    key: 'height',
    label: 'Height',
    align: 'right',
    render: (item) => withUnit(item.height, item.lengthUnit),
    width: 0.9,
  },
  discount: {
    key: 'discount',
    label: 'Discount',
    align: 'right',
    render: (item, currency) => (item.discountAmount ? `-${formatMoney(item.discountAmount, currency)}` : '—'),
    width: 1.0,
  },
  tax: {
    key: 'tax',
    label: 'Tax',
    align: 'right',
    render: (item, currency) => (item.taxAmount ? formatMoney(item.taxAmount, currency) : '—'),
    width: 0.9,
  },
};

const ITEM_NAME_COLUMN: PdfItemColumn = {
  key: 'itemName',
  label: 'Item',
  align: 'left',
  render: (item) => item.itemName,
  width: 2.6,
};

/** Printed in the Unit price column of a Total Item Price line: its Total is the entered price, not quantity × price. */
export const TOTAL_PRICE_LABEL = 'Total price';

const UNIT_PRICE_COLUMN: PdfItemColumn = {
  key: 'unitPrice',
  label: 'Unit price',
  align: 'right',
  // A Total Item Price line has no unit price (stored as 0): label it, as the app's own rows do ("Total item price"),
  // rather than a misleading "$0.00" or an unexplained dash (QA BUG-07).
  // A unit price keeps its up-to-4 decimals so the printed line multiplies out to its total (QA BUG-03).
  render: (item, currency) => (item.priceMode === 'total' ? TOTAL_PRICE_LABEL : formatUnitPrice(item.unitPrice, currency)),
  width: 1.5,
};

const TOTAL_COLUMN: PdfItemColumn = {
  key: 'total',
  label: 'Total',
  align: 'right',
  render: (item, currency) => formatMoney(item.lineTotal, currency),
  width: 1.5,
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
    width: 2.0,
  };
}

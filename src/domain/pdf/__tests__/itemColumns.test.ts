import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import {
  getPdfItemColumns,
  getPdfItemColumnsForItems,
  getPdfItemDetailLines,
  PDF_ITEM_TABLE_COLUMNS,
  TOTAL_PRICE_LABEL,
} from '../itemColumns';

const baseItem: InvoiceItemSnapshot = {
  id: 'line-1',
  itemId: null,
  itemName: 'Steel Pipe',
  description: null,
  sku: null,
  quantity: 2,
  unit: 'pcs',
  weight: null,
  length: null,
  width: null,
  height: null,
  unitPrice: 100,
  discountPercent: null,
  taxPercent: null,
  subtotal: 200,
  discountAmount: 0,
  taxAmount: 0,
  lineTotal: 200,
};

describe('getPdfItemColumns', () => {
  it('always includes Item, Unit price, and Total', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const keys = getPdfItemColumns(config).map((c) => c.key);
    expect(keys).toEqual(['itemName', 'sku', 'quantity', 'unit', 'discount', 'tax', 'unitPrice', 'total']);
  });

  it('adds a Weight column only when the invoice type includes it ("weight when applicable")', () => {
    const withoutWeight = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const withWeight = resolveInvoiceFieldConfig({ invoiceTypeId: 'weight', customFieldKeys: [] });
    expect(getPdfItemColumns(withoutWeight).some((c) => c.key === 'weight')).toBe(false);
    expect(getPdfItemColumns(withWeight).some((c) => c.key === 'weight')).toBe(true);
  });

  it('shows Area/Volume dimensions in one measurement column, not separate Length/Width/Height columns', () => {
    for (const invoiceTypeId of ['area', 'volume'] as const) {
      const config = resolveInvoiceFieldConfig({ invoiceTypeId, customFieldKeys: [] });
      const keys = getPdfItemColumns(config).map((c) => c.key);
      expect(keys).toEqual(['itemName', 'sku', 'measurement', 'discount', 'tax', 'unitPrice', 'total']);
    }
  });

  it('keeps the Length column for the Length method, and Custom dimension fields as their own columns', () => {
    const length = resolveInvoiceFieldConfig({ invoiceTypeId: 'length', customFieldKeys: [] });
    expect(getPdfItemColumns(length).map((c) => c.key)).toContain('length');
    const custom = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'unitPrice', 'length', 'width'] });
    expect(getPdfItemColumns(custom).map((c) => c.key)).toEqual(['itemName', 'length', 'width', 'unitPrice', 'total']);
  });

  it('respects a Custom selection that only picked a subset of optional fields', () => {
    const config = resolveInvoiceFieldConfig({
      invoiceTypeId: 'custom',
      customFieldKeys: ['itemName', 'unitPrice', 'sku'],
    });
    const keys = getPdfItemColumns(config).map((c) => c.key);
    expect(keys).toEqual(['itemName', 'sku', 'unitPrice', 'total']);
  });

  it("drops every optional column no line has a value for, but always keeps Item, Unit price and Total", () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    // No SKU, no unit, no discount, no tax on any line.
    const bare: InvoiceItemSnapshot = { ...baseItem, unit: null, quantity: 3 };
    const keys = getPdfItemColumnsForItems(config, [bare], 'USD').map((c) => c.key);
    expect(keys).toEqual(['itemName', 'quantity', 'unitPrice', 'total']);
  });

  it('keeps a column as soon as one line has a value for it', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const plain: InvoiceItemSnapshot = { ...baseItem, unit: null };
    const withSkuAndTax: InvoiceItemSnapshot = { ...baseItem, id: 'line-2', sku: 'SKU-1', unit: null, taxAmount: 5 };
    const keys = getPdfItemColumnsForItems(config, [plain, withSkuAndTax], 'USD').map((c) => c.key);
    expect(keys).toEqual(['itemName', 'sku', 'quantity', 'tax', 'unitPrice', 'total']);
  });

  it('drops the Qty column only when no line has a quantity', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const keys = getPdfItemColumnsForItems(config, [{ ...baseItem, quantity: null }], 'USD').map((c) => c.key);
    expect(keys).not.toContain('quantity');
  });

  it('heads a Length column "Measure" when a line uses a non-length unit, and keeps "Length" otherwise', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'length', customFieldKeys: [] });
    const yards: InvoiceItemSnapshot = { ...baseItem, quantity: null, unit: null, length: 20, lengthUnit: 'yd' };
    const kilos: InvoiceItemSnapshot = { ...yards, id: 'line-2', length: 458, lengthUnit: 'kg' };
    const label = (items: InvoiceItemSnapshot[]) =>
      getPdfItemColumnsForItems(config, items, 'USD').find((c) => c.key === 'length')?.label;
    expect(label([yards])).toBe('Length');
    expect(label([yards, kilos])).toBe('Measure');
  });

  it('heads a Weight column "Measure" when a line uses a non-weight unit', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'weight', customFieldKeys: [] });
    const kilos: InvoiceItemSnapshot = { ...baseItem, quantity: null, unit: null, weight: 5, weightUnit: 'kg' };
    const metres: InvoiceItemSnapshot = { ...kilos, id: 'line-2', weightUnit: 'm' };
    const label = (items: InvoiceItemSnapshot[]) =>
      getPdfItemColumnsForItems(config, items, 'USD').find((c) => c.key === 'weight')?.label;
    expect(label([kilos])).toBe('Weight');
    expect(label([kilos, metres])).toBe('Measure');
  });

  it('renders each column\'s value from the item snapshot', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const columns = getPdfItemColumns(config);
    const itemName = columns.find((c) => c.key === 'itemName')!;
    const unitPrice = columns.find((c) => c.key === 'unitPrice')!;
    const total = columns.find((c) => c.key === 'total')!;
    expect(itemName.render(baseItem, 'USD')).toBe('Steel Pipe');
    expect(unitPrice.render(baseItem, 'USD')).toBe('$100.00');
    expect(total.render(baseItem, 'USD')).toBe('$200.00');
  });
});

describe('PDF_ITEM_TABLE_COLUMNS (the generated PDF\'s line-items table)', () => {
  it('is exactly #, Item, Rate, Amount', () => {
    expect(PDF_ITEM_TABLE_COLUMNS.map((c) => c.label)).toEqual(['#', 'Item', 'Rate', 'Amount']);
  });

  it('numbers the lines 1..n in print order', () => {
    const serial = PDF_ITEM_TABLE_COLUMNS[0];
    expect([0, 1, 2].map((index) => serial.render(baseItem, 'USD', index))).toEqual(['1', '2', '3']);
  });

  it('shows the unit price as Rate, or a Total-price line\'s entered price with a "Total price" note', () => {
    const rate = PDF_ITEM_TABLE_COLUMNS.find((c) => c.key === 'rate')!;
    const amount = PDF_ITEM_TABLE_COLUMNS.find((c) => c.key === 'amount')!;
    expect(rate.render(baseItem, 'USD', 0)).toBe('$100.00');
    expect(rate.renderNote?.(baseItem)).toBeNull();
    const totalLine: InvoiceItemSnapshot = { ...baseItem, priceMode: 'total', unitPrice: 0, totalPrice: 900, subtotal: 900, lineTotal: 900 };
    expect(rate.render(totalLine, 'USD', 0)).toBe('$900.00');
    expect(rate.renderNote?.(totalLine)).toBe(TOTAL_PRICE_LABEL);
    expect(amount.render(baseItem, 'USD', 0)).toBe('$200.00');
  });
});

describe('getPdfItemDetailLines (the Item cell, under the name)', () => {
  const area = resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] });
  const volume = resolveInvoiceFieldConfig({ invoiceTypeId: 'volume', customFieldKeys: [] });
  const measured = (overrides: Partial<InvoiceItemSnapshot>): InvoiceItemSnapshot => ({
    ...baseItem,
    quantity: null,
    unit: null,
    unitPrice: 10,
    lengthUnit: 'm',
    ...overrides,
  });
  const linesOf = (config: ReturnType<typeof resolveInvoiceFieldConfig>, item: InvoiceItemSnapshot, items = [item]) =>
    getPdfItemDetailLines(config, items, 'USD')(item);

  it('prints an area line\'s formula with its exact result', () => {
    const item = measured({ pricingMethodId: 'area', length: 3.5, width: 2.25, measurementMode: 'calculate' });
    expect(linesOf(area, item)).toEqual(['Area: 3.5 × 2.25 = 7.875 m²']);
  });

  it('prints only the result for a directly entered area line, never its stored dimensions', () => {
    const item = measured({ pricingMethodId: 'area', length: 77, width: 88, measurementMode: 'total', totalMeasurement: 7.875 });
    expect(linesOf(area, item)).toEqual(['Area: 7.875 m²']);
  });

  it('prints a volume line\'s formula', () => {
    const item = measured({ pricingMethodId: 'volume', length: 2, width: 3, height: 4, measurementMode: 'calculate' });
    expect(linesOf(volume, item)).toEqual(['Volume: 2 × 3 × 4 = 24 m³']);
  });

  it('puts an area line\'s SKU on the same line, before the formula', () => {
    const item = measured({ pricingMethodId: 'area', sku: 'ABC-12', length: 3.5, width: 2.25, measurementMode: 'calculate' });
    expect(linesOf(area, item)).toEqual(['SKU ABC-12 · Area: 3.5 × 2.25 = 7.875 m²']);
  });

  it('prints a quantity line\'s fields with their labels, joined with ·', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const item: InvoiceItemSnapshot = { ...baseItem, sku: 'ABC-12', quantity: 5, unit: 'pcs' };
    expect(linesOf(config, item)).toEqual(['SKU ABC-12 · Qty: 5 · Unit pcs']);
  });

  it('prints a weight line with its unit, and the "Measure" label on an invoice with mixed units', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'weight', customFieldKeys: [] });
    const kilos = measured({ weight: 25, weightUnit: 'kg', lengthUnit: null });
    const metres = measured({ id: 'line-2', weight: 3, weightUnit: 'm', lengthUnit: null });
    expect(linesOf(config, kilos)).toEqual(['Weight: 25 kg']);
    expect(linesOf(config, kilos, [kilos, metres])).toEqual(['Measure: 25 kg']);
  });

  it('prints a length line as "Length: 12 m"', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'length', customFieldKeys: [] });
    expect(linesOf(config, measured({ length: 12 }))).toEqual(['Length: 12 m']);
  });

  it('prints the description first, when the invoice type has a description field', () => {
    const withDescription = resolveInvoiceFieldConfig({
      invoiceTypeId: 'custom',
      customFieldKeys: ['itemName', 'description', 'quantity', 'unitPrice'],
    });
    const withoutDescription = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'quantity', 'unitPrice'] });
    const item: InvoiceItemSnapshot = { ...baseItem, unit: null, description: 'Galvanised, 2m' };
    expect(linesOf(withDescription, item)).toEqual(['Galvanised, 2m', 'Qty: 2']);
    expect(linesOf(withoutDescription, item)).toEqual(['Qty: 2']);
  });

  it('prints a 6-decimal volume result exactly', () => {
    const item = measured({ pricingMethodId: 'volume', length: 1.25, width: 1.25, height: 1.25, measurementMode: 'calculate' });
    expect(linesOf(volume, item)).toEqual(['Volume: 1.25 × 1.25 × 1.25 = 1.953125 m³']);
  });

  it('prints a directly entered volume line as just its result', () => {
    const item = measured({ pricingMethodId: 'volume', length: 55, width: 66, height: 33, measurementMode: 'total', totalMeasurement: 24 });
    expect(linesOf(volume, item)).toEqual(['Volume: 24 m³']);
  });

  it('prints a length line on a mixed-unit invoice with the "Measure" label', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'length', customFieldKeys: [] });
    const yards = measured({ length: 5.5, lengthUnit: 'yd' });
    const kilos = measured({ id: 'line-2', length: 458, lengthUnit: 'kg' });
    expect(linesOf(config, yards, [yards, kilos])).toEqual(['Measure: 5.5 yd']);
  });

  it('prints a time line with its duration unit', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'time', customFieldKeys: [] });
    const item = measured({ pricingMethodId: 'time', quantity: 5, timeUnit: 'hour', lengthUnit: null });
    expect(linesOf(config, item)).toEqual(['Qty: 5 hour']);
  });

  it('prints each of a Custom invoice\'s dimension fields in the same pattern', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'unitPrice', 'length', 'width'] });
    expect(linesOf(config, measured({ length: 12, width: 3 }))).toEqual(['Length: 12 m · Width: 3 m']);
  });

  describe('Discount/Tax line', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] });
    const item = (overrides: Partial<InvoiceItemSnapshot>) =>
      measured({ pricingMethodId: 'area', length: 3.5, width: 2.25, measurementMode: 'calculate', ...overrides });

    it('shows both, discount first', () => {
      const lines = linesOf(config, item({ discountPercent: 20, discountAmount: 7.88, taxPercent: 10, taxAmount: 14.17 }));
      expect(lines).toEqual(['Area: 3.5 × 2.25 = 7.875 m²', 'Discount (20%) −$7.88 · Tax (10%) +$14.17']);
    });

    it('shows only the part that has a value', () => {
      expect(linesOf(config, item({ discountPercent: 20, discountAmount: 7.88 }))[1]).toBe('Discount (20%) −$7.88');
      expect(linesOf(config, item({ taxPercent: 10, taxAmount: 14.17 }))[1]).toBe('Tax (10%) +$14.17');
    });

    it('adds no line when the line has neither', () => {
      expect(linesOf(config, item({ discountPercent: 0, discountAmount: 0, taxPercent: null, taxAmount: 0 }))).toEqual([
        'Area: 3.5 × 2.25 = 7.875 m²',
      ]);
    });
  });
});

describe('"=" only where a formula is applied', () => {
  const lineFor = (invoiceTypeId: 'general' | 'time' | 'weight' | 'length' | 'area' | 'volume', overrides: Partial<InvoiceItemSnapshot>) => {
    const item: InvoiceItemSnapshot = { ...baseItem, unit: null, quantity: null, pricingMethodId: invoiceTypeId, ...overrides };
    return getPdfItemDetailLines(resolveInvoiceFieldConfig({ invoiceTypeId, customFieldKeys: [] }), [item], 'USD')(item)[0];
  };

  it('prints entered values as "Label: value unit"', () => {
    expect(lineFor('weight', { weight: 5, weightUnit: 'kg' })).toBe('Weight: 5 kg');
    expect(lineFor('length', { length: 5.5, lengthUnit: 'm' })).toBe('Length: 5.5 m');
    expect(lineFor('time', { quantity: 5, timeUnit: 'hour' })).toBe('Qty: 5 hour');
    expect(lineFor('general', { quantity: 5 })).toBe('Qty: 5');
    expect(lineFor('area', { lengthUnit: 'm', measurementMode: 'total', totalMeasurement: 7.875 })).toBe('Area: 7.875 m²');
    expect(lineFor('volume', { lengthUnit: 'm', measurementMode: 'total', totalMeasurement: 24 })).toBe('Volume: 24 m³');
  });

  it('uses "=" only for a calculated Area/Volume', () => {
    expect(lineFor('area', { length: 3.5, width: 2.25, lengthUnit: 'm', measurementMode: 'calculate' })).toBe('Area: 3.5 × 2.25 = 7.875 m²');
    expect(lineFor('volume', { length: 1.25, width: 1.25, height: 1.25, lengthUnit: 'm', measurementMode: 'calculate' })).toBe(
      'Volume: 1.25 × 1.25 × 1.25 = 1.953125 m³',
    );
  });
});

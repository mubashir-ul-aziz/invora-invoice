import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import { getPdfItemColumns, getPdfItemColumnsForItems } from '../itemColumns';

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

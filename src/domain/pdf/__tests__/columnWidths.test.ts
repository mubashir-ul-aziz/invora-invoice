import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import { computeItemColumnWidths, estimateTextWidthPx } from '../columnWidths';
import { getPdfItemColumnsForItems } from '../itemColumns';

const line = (overrides: Partial<InvoiceItemSnapshot>): InvoiceItemSnapshot => ({
  id: 'l',
  itemId: null,
  itemName: 'Item',
  description: null,
  sku: null,
  quantity: null,
  unit: null,
  weight: null,
  length: null,
  width: null,
  height: null,
  unitPrice: 20,
  discountPercent: null,
  taxPercent: null,
  subtotal: 400,
  discountAmount: 0,
  taxAmount: 0,
  lineTotal: 400,
  ...overrides,
});

const A4_CONTENT_PX = (210 / 25.4) * 96 - 60;
const BODY_FONT_PX = 9.5 * (96 / 72);

describe('computeItemColumnWidths', () => {
  const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'length', customFieldKeys: [] });

  it('always sums to 100%', () => {
    const items = [line({ length: 20, lengthUnit: 'yd' })];
    const columns = getPdfItemColumnsForItems(config, items, 'USD');
    const widths = computeItemColumnWidths(columns, items, 'USD', 'a4');
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
  });

  it('gives the Item column all the room the dropped columns would have used', () => {
    const items = [line({ length: 20, lengthUnit: 'yd' })];
    const columns = getPdfItemColumnsForItems(config, items, 'USD');
    expect(columns.map((c) => c.key)).toEqual(['itemName', 'length', 'unitPrice', 'total']);
    const widths = computeItemColumnWidths(columns, items, 'USD', 'a4');
    expect(widths[0]).toBeGreaterThan(55);
  });

  it('makes every amount column wide enough for its longest value (the reported overlap)', () => {
    // The invoice from the bug report: huge discounts/taxes next to each other.
    const items = [
      line({ id: 'a', sku: 'Sku nunbr', length: 20, lengthUnit: 'yd', discountAmount: 80, taxAmount: 64, lineTotal: 384 }),
      line({ id: 'b', sku: 'Sku', length: 458, lengthUnit: 'kg', unitPrice: 169, discountAmount: 15480.4, taxAmount: 12384.32, lineTotal: 74305.92 }),
      line({ id: 'c', sku: 'Sku', length: 2569741, lengthUnit: 'yd', discountAmount: 51394820, lineTotal: 0 }),
      line({ id: 'd', length: 1478526, priceMode: 'total', unitPrice: 0, subtotal: 1478526, discountAmount: 295705.2, taxAmount: 236564.16, lineTotal: 1419384.96 }),
    ];
    const columns = getPdfItemColumnsForItems(config, items, 'USD');
    const widths = computeItemColumnWidths(columns, items, 'USD', 'a4');
    const widthOf = (key: string) => (widths[columns.findIndex((c) => c.key === key)] / 100) * A4_CONTENT_PX;
    // Real Arial glyph widths are below the estimate, so "fits the estimate minus padding" means it fits on paper.
    expect(widthOf('discount') - 12).toBeGreaterThanOrEqual(estimateTextWidthPx('-$51,394,820.00', BODY_FONT_PX) * 0.85);
    expect(widthOf('tax') - 12).toBeGreaterThanOrEqual(estimateTextWidthPx('$236,564.16', BODY_FONT_PX) * 0.85);
    expect(widthOf('unitPrice') - 12).toBeGreaterThanOrEqual(estimateTextWidthPx('$1,478,526.00', BODY_FONT_PX) * 0.85);
    expect(widthOf('total') - 12).toBeGreaterThanOrEqual(estimateTextWidthPx('$1,419,384.96', BODY_FONT_PX) * 0.85);
    // ...and the Item column still keeps a usable share.
    expect(widths[0]).toBeGreaterThanOrEqual(22 - 1e-9);
  });

  it('never squeezes the Item column below 22%, however many wide columns there are', () => {
    const huge = 123456789012.34;
    const items = [line({ sku: 'A-VERY-LONG-SKU-CODE-1234567890', length: huge, lengthUnit: 'yd', unitPrice: huge, discountAmount: huge, taxAmount: huge, lineTotal: huge })];
    const columns = getPdfItemColumnsForItems(config, items, 'USD');
    const widths = computeItemColumnWidths(columns, items, 'USD', 'letter');
    expect(widths[0]).toBeCloseTo(22, 5);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
  });
});

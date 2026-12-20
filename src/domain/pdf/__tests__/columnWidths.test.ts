import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import { computeItemColumnWidths, estimateTextWidthPx } from '../columnWidths';
import { PDF_ITEM_TABLE_COLUMNS } from '../itemColumns';
import type { PdfPageSize } from '../pageSize';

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

const CONTENT_PX: Record<PdfPageSize, number> = { a4: (210 / 25.4) * 96 - 60, letter: 8.5 * 96 - 60 };
const BODY_FONT_PX = 9.5 * (96 / 72);
const HEADER_FONT_PX = 9 * (96 / 72);
const PADDING_PX = 12;
const PAGE_SIZES: PdfPageSize[] = ['a4', 'letter'];

const columns = PDF_ITEM_TABLE_COLUMNS;
const indexOf = (key: string) => columns.findIndex((c) => c.key === key);
const widthPx = (widths: number[], key: string, pageSize: PdfPageSize) => (widths[indexOf(key)] / 100) * CONTENT_PX[pageSize];

describe('computeItemColumnWidths', () => {
  it.each(PAGE_SIZES)('always sums to 100%% on %s', (pageSize) => {
    const widths = computeItemColumnWidths(columns, [line({})], 'USD', pageSize);
    expect(widths).toHaveLength(4);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
  });

  it.each(PAGE_SIZES)('gives Rate and Amount room for their longest value on one line, on %s', (pageSize) => {
    const items = [
      line({ id: 'a', unitPrice: 10, lineTotal: 78.75 }),
      line({ id: 'b', unitPrice: 1000, lineTotal: 3086.25 }),
      line({ id: 'c', priceMode: 'total', unitPrice: 0, totalPrice: 1478526, subtotal: 1478526, lineTotal: 1419384.96 }),
    ];
    const widths = computeItemColumnWidths(columns, items, 'USD', pageSize);
    // Real glyph widths are below the estimate, so "fits the estimate" means it fits on paper.
    expect(widthPx(widths, 'rate', pageSize) - PADDING_PX).toBeGreaterThanOrEqual(estimateTextWidthPx('$1,478,526.00', BODY_FONT_PX) - 1e-6);
    expect(widthPx(widths, 'amount', pageSize) - PADDING_PX).toBeGreaterThanOrEqual(estimateTextWidthPx('$1,419,384.96', BODY_FONT_PX) - 1e-6);
  });

  // Device PDFs INV-07/INV-09 (Classic, A4): Rate got 85px of text room and "$10.00 / m²" and "$1.00 / hour" still
  // dropped their unit to a second line; Amount's 57px left "Amount" and "$360.00" against the border. These are
  // what those cells measured on paper, with a little room to spare.
  it('leaves the room the real device font needs for "$10.00 / m²", "$1.00 / hour" and the Amount header', () => {
    const area = [
      line({ id: 'a', pricingMethodId: 'area', length: 3.5, width: 2.25, lengthUnit: 'm', unitPrice: 10, lineTotal: 78.75 }),
      line({ id: 'b', pricingMethodId: 'area', measurementMode: 'total', totalMeasurement: 144, lengthUnit: 'm', unitPrice: 2.5, lineTotal: 360 }),
    ];
    const areaWidths = computeItemColumnWidths(columns, area, 'USD', 'a4', 'area');
    expect(widthPx(areaWidths, 'rate', 'a4') - PADDING_PX).toBeGreaterThan(92);
    expect(widthPx(areaWidths, 'amount', 'a4') - PADDING_PX).toBeGreaterThan(64);

    const time = [line({ id: 't', pricingMethodId: 'time', quantity: 1, timeUnit: 'hour', unitPrice: 1, lineTotal: 1 })];
    expect(widthPx(computeItemColumnWidths(columns, time, 'USD', 'a4', 'time'), 'rate', 'a4') - PADDING_PX).toBeGreaterThan(95);
  });

  it('sizes Rate and Amount from their header when every value is shorter', () => {
    const widths = computeItemColumnWidths(columns, [line({ unitPrice: 1, lineTotal: 1 })], 'USD', 'a4');
    expect(widthPx(widths, 'amount', 'a4') - PADDING_PX).toBeGreaterThanOrEqual(estimateTextWidthPx('Amount', HEADER_FONT_PX));
    expect(widthPx(widths, 'amount', 'a4') - PADDING_PX).toBeGreaterThan(estimateTextWidthPx('$1.00', BODY_FONT_PX));
  });

  it('keeps # narrow: just wide enough for the largest serial number', () => {
    const few = computeItemColumnWidths(columns, [line({})], 'USD', 'a4');
    const many = computeItemColumnWidths(columns, Array.from({ length: 120 }, (_, i) => line({ id: `l${i}` })), 'USD', 'a4');
    expect(widthPx(few, 'serial', 'a4')).toBeLessThan(30);
    expect(widthPx(many, 'serial', 'a4') - PADDING_PX).toBeGreaterThanOrEqual(estimateTextWidthPx('120', BODY_FONT_PX) - 1e-6);
    expect(widthPx(many, 'serial', 'a4')).toBeGreaterThan(widthPx(few, 'serial', 'a4'));
  });

  it.each(PAGE_SIZES)('leaves the Item column most of the table, even for huge amounts, on %s', (pageSize) => {
    const typical = computeItemColumnWidths(columns, [line({ unitPrice: 10, lineTotal: 85.04 })], 'USD', pageSize);
    expect(typical[indexOf('itemName')]).toBeGreaterThan(70);
    const huge = 123456789012.34;
    const extreme = computeItemColumnWidths(columns, [line({ unitPrice: huge, lineTotal: huge })], 'USD', pageSize);
    expect(extreme[indexOf('itemName')]).toBeGreaterThan(40);
    expect(extreme.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
  });
});

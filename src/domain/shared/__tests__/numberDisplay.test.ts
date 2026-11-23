import { formatUnitPrice } from '@/domain/business/currency';
import { calculateLineTotal } from '@/domain/invoice/calculations';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { getPdfItemColumns } from '@/domain/pdf/itemColumns';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import { formatMeasure } from '../numberDisplay';

describe('formatMeasure', () => {
  it.each([
    [86.625, '86.625'],
    [1.235, '1.235'],
    [2.5, '2.5'],
    [3, '3'],
    [0, '0'],
    [60000, '60,000'],
    [1234567.123456, '1,234,567.123456'],
    [0.1 + 0.2, '0.3'],
    [1.234567 * 2.5, '3.086418'],
    [999_999_999_999, '999,999,999,999'],
    [-2.5, '-2.5'],
    [-0.0000001, '0'],
  ])('%p → %p', (value, expected) => {
    expect(formatMeasure(value)).toBe(expected);
  });
});

describe('formatUnitPrice', () => {
  it.each([
    [1.1234, 'USD', '$1.1234'],
    [33.333, 'EUR', '€33.333'],
    [3.99, 'USD', '$3.99'],
    [5, 'USD', '$5.00'],
    [0.5, 'USD', '$0.50'],
    [12.345, 'GBP', '£12.345'],
    [1234.5, 'USD', '$1,234.50'],
    [9_999_999_999.99, 'USD', '$9,999,999,999.99'],
    [0, 'USD', '$0.00'],
  ])('%p %s → %p', (amount, currency, expected) => {
    expect(formatUnitPrice(amount, currency)).toBe(expected);
  });
});

/**
 * QA BUG-03 regression: what the customer sees (quantity, unit price) must
 * multiply out to the total they're charged. Expected strings and totals are
 * written out by hand from the QA report, not derived from app functions.
 */
describe('displayed line arithmetic reconciles (QA D-01/D-02/D-03)', () => {
  function snapshot(overrides: Partial<InvoiceItemSnapshot>): InvoiceItemSnapshot {
    return {
      id: 'l1',
      itemId: null,
      itemName: 'Line',
      description: null,
      sku: null,
      quantity: null,
      unit: null,
      weight: null,
      weightUnit: null,
      length: null,
      width: null,
      height: null,
      lengthUnit: null,
      timeUnit: null,
      unitPrice: 0,
      discountPercent: null,
      taxPercent: null,
      subtotal: 0,
      discountAmount: 0,
      taxAmount: 0,
      lineTotal: 0,
      ...overrides,
    } as InvoiceItemSnapshot;
  }

  it('D-01 area: 10.5 ft × 8.25 ft = 86.625 ft² × $3.99 = $345.63', () => {
    const measurements = { quantity: null, weight: null, length: 10.5, width: 8.25, height: null, lengthUnit: 'ft' };
    expect(describeLineMeasurement('area', measurements)).toBe('10.5 ft × 8.25 ft = 86.625 ft²');
    const calc = calculateLineTotal({ ...measurements, unitPrice: 3.99, discountPercent: null, taxPercent: null }, 'area');
    expect(calc.lineTotal).toBe(345.63); // 86.625 × 3.99 = 345.63375
    expect(formatUnitPrice(3.99, 'USD')).toBe('$3.99');
  });

  it('D-02 weight: 1.235 kg × $100 = $123.50 (not "1.24 kg")', () => {
    const measurements = { quantity: null, weight: 1.235, length: null, width: null, height: null, weightUnit: 'kg' };
    expect(describeLineMeasurement('weight', measurements)).toBe('1.235 kg');
    const calc = calculateLineTotal({ ...measurements, unitPrice: 100, discountPercent: null, taxPercent: null }, 'weight');
    expect(calc.lineTotal).toBe(123.5);
  });

  it('D-03 unit price: 3 × $1.1234 = $3.37 (not "$1.12"); 1.5 × €33.333 = €50.00', () => {
    expect(formatUnitPrice(1.1234, 'USD')).toBe('$1.1234');
    expect(calculateLineTotal({ quantity: 3, unitPrice: 1.1234, discountPercent: null, taxPercent: null }).lineTotal).toBe(3.37);
    expect(formatUnitPrice(33.333, 'EUR')).toBe('€33.333');
    expect(calculateLineTotal({ quantity: 1.5, unitPrice: 33.333, discountPercent: null, taxPercent: null }).lineTotal).toBe(50);
  });

  it('PDF columns print the full-precision measurement and unit price', () => {
    const areaColumns = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] }));
    const item = snapshot({ pricingMethodId: 'area', length: 10.5, width: 8.25, lengthUnit: 'ft', unitPrice: 3.99, lineTotal: 345.63 } as Partial<InvoiceItemSnapshot>);
    const rendered = Object.fromEntries(areaColumns.map((column) => [column.key, column.render(item, 'USD')]));
    expect(rendered.measurement).toBe('10.5 ft × 8.25 ft = 86.625 ft²');
    expect(rendered.unitPrice).toBe('$3.99');
    expect(rendered.total).toBe('$345.63');

    const weightColumns = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'weight', customFieldKeys: [] }));
    const weightItem = snapshot({ weight: 1.235, weightUnit: 'kg', unitPrice: 1.1234, lineTotal: 1.39 });
    const weightRendered = Object.fromEntries(weightColumns.map((column) => [column.key, column.render(weightItem, 'USD')]));
    expect(weightRendered.weight).toBe('1.235 kg');
    expect(weightRendered.unitPrice).toBe('$1.1234');
  });

  it('formats measurements identically in the app and the PDF (QA BUG-06: "2.5 lb", "60,000 cm³")', () => {
    expect(describeLineMeasurement('weight', { quantity: null, weight: 2.5, length: null, width: null, height: null, weightUnit: 'lb' })).toBe('2.5 lb');
    const weightColumns = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'weight', customFieldKeys: [] }));
    const weightColumn = weightColumns.find((column) => column.key === 'weight')!;
    expect(weightColumn.render(snapshot({ weight: 2.5, weightUnit: 'lb' }), 'USD')).toBe('2.5 lb');
    expect(
      describeLineMeasurement('volume', { quantity: null, weight: null, length: 50, width: 40, height: 30, lengthUnit: 'cm' }),
    ).toBe('50 cm × 40 cm × 30 cm = 60,000 cm³');
  });
});

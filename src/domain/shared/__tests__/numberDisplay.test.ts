import { formatAmount, formatCurrency, formatUnitPrice } from '@/domain/business/currency';
import { calculateLineTotal } from '@/domain/invoice/calculations';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { getPdfItemColumns } from '@/domain/pdf/itemColumns';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import { formatMeasure, truncateToFixed } from '../numberDisplay';

describe('formatMeasure', () => {
  it.each([
    [86.625, '86.62'],
    [1.235, '1.23'],
    [2.5, '2.5'],
    [3, '3'],
    [0, '0'],
    [60000, '60,000'],
    [1234567.123456, '1,234,567.12'],
    [0.1 + 0.2, '0.3'],
    [1.234567 * 2.5, '3.08'],
    [999_999_999_999, '999,999,999,999'],
    [-2.5, '-2.5'],
    [-0.0000001, '0'],
    [-7.899, '-7.89'],
    [4.35 * 100, '435'], // 434.99999999999994 as a double
    [Infinity, 'Infinity'],
  ])('%p → %p', (value, expected) => {
    expect(formatMeasure(value)).toBe(expected);
  });
});

describe('decimals are cut off, never rounded (TC-INV-024)', () => {
  it.each([
    [7.875, '7.87'],
    [7.899, '7.89'],
    [10.999, '10.99'],
    [5.555, '5.55'],
    [1.15, '1.15'], // 1.15 * 100 is 114.99999999999999
    [8.29, '8.29'],
    [0.1 + 0.2, '0.30'],
    [0, '0.00'],
    [-0, '0.00'],
    [-0.001, '0.00'],
    [0.009, '0.00'],
    [1e-7, '0.00'],
    [-10.999, '-10.99'],
    [9_999_999_999.99, '9999999999.99'],
  ])('%p → %p', (value, expected) => {
    expect(truncateToFixed(value)).toBe(expected);
  });

  it('never changes an amount that is already whole cents', () => {
    for (let cents = 0; cents <= 200_000; cents += 1) {
      const text = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
      if (truncateToFixed(cents / 100) !== text) throw new Error(`${text} shown as ${truncateToFixed(cents / 100)}`);
    }
  });

  it('applies to money, with the sign and separators unchanged', () => {
    expect(formatCurrency(1234.999, 'USD')).toBe('$1,234.99');
    expect(formatCurrency(-42.509, 'EUR')).toBe('-€42.50');
    expect(formatCurrency(-0.001, 'USD')).toBe('$0.00');
    expect(formatCurrency(0, 'USD')).toBe('$0.00');
    expect(formatAmount(10.999)).toBe('10.99');
  });
});

describe('formatUnitPrice', () => {
  it.each([
    [1.1234, 'USD', '$1.12'],
    [33.333, 'EUR', '€33.33'],
    [3.99, 'USD', '$3.99'],
    [5, 'USD', '$5.00'],
    [0.5, 'USD', '$0.50'],
    [12.345, 'GBP', '£12.34'],
    [1234.5, 'USD', '$1,234.50'],
    [9_999_999_999.99, 'USD', '$9,999,999,999.99'],
    [0, 'USD', '$0.00'],
  ])('%p %s → %p', (amount, currency, expected) => {
    expect(formatUnitPrice(amount, currency)).toBe(expected);
  });
});

/**
 * Display is truncated to 2 decimals (TC-INV-024), but lines are still priced
 * from the full-precision values (QA BUG-03 lines). Expected strings and
 * totals are written out by hand, not derived from app functions.
 */
describe('truncated display, full-precision pricing (QA D-01/D-02/D-03)', () => {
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

  it('D-01 area: 86.625 ft² shows as 86.62 ft² and is priced as 86.625 × $3.99 = $345.63', () => {
    const measurements = { quantity: null, weight: null, length: 10.5, width: 8.25, height: null, lengthUnit: 'ft' };
    expect(describeLineMeasurement('area', measurements)).toBe('10.5 ft × 8.25 ft = 86.62 ft²');
    const calc = calculateLineTotal({ ...measurements, unitPrice: 3.99, discountPercent: null, taxPercent: null }, 'area');
    expect(calc.lineTotal).toBe(345.63); // 86.625 × 3.99 = 345.63375
    expect(formatUnitPrice(3.99, 'USD')).toBe('$3.99');
  });

  it('D-02 weight: 1.235 kg shows as 1.23 kg and is priced as 1.235 × $100 = $123.50', () => {
    const measurements = { quantity: null, weight: 1.235, length: null, width: null, height: null, weightUnit: 'kg' };
    expect(describeLineMeasurement('weight', measurements)).toBe('1.23 kg');
    const calc = calculateLineTotal({ ...measurements, unitPrice: 100, discountPercent: null, taxPercent: null }, 'weight');
    expect(calc.lineTotal).toBe(123.5);
  });

  it('D-03 unit price: $1.1234 shows as $1.12, 3 × 1.1234 = $3.37; 1.5 × €33.333 = €50.00', () => {
    expect(formatUnitPrice(1.1234, 'USD')).toBe('$1.12');
    expect(calculateLineTotal({ quantity: 3, unitPrice: 1.1234, discountPercent: null, taxPercent: null }).lineTotal).toBe(3.37);
    expect(formatUnitPrice(33.333, 'EUR')).toBe('€33.33');
    expect(calculateLineTotal({ quantity: 1.5, unitPrice: 33.333, discountPercent: null, taxPercent: null }).lineTotal).toBe(50);
  });

  it('PDF columns print the measurement and unit price truncated to 2 decimals', () => {
    const areaColumns = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] }));
    const item = snapshot({ pricingMethodId: 'area', length: 10.5, width: 8.25, lengthUnit: 'ft', unitPrice: 3.99, lineTotal: 345.63 } as Partial<InvoiceItemSnapshot>);
    const rendered = Object.fromEntries(areaColumns.map((column) => [column.key, column.render(item, 'USD')]));
    expect(rendered.measurement).toBe('10.5 ft × 8.25 ft = 86.62 ft²');
    expect(rendered.unitPrice).toBe('$3.99');
    expect(rendered.total).toBe('$345.63');

    const weightColumns = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'weight', customFieldKeys: [] }));
    const weightItem = snapshot({ weight: 1.235, weightUnit: 'kg', unitPrice: 1.1234, lineTotal: 1.39 });
    const weightRendered = Object.fromEntries(weightColumns.map((column) => [column.key, column.render(weightItem, 'USD')]));
    expect(weightRendered.weight).toBe('1.23 kg');
    expect(weightRendered.unitPrice).toBe('$1.12');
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

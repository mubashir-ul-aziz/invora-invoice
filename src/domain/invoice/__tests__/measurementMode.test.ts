import { calculateInvoiceTotals, calculateLineTotal, toLineCalcInput, type LineCalcInput } from '@/domain/invoice/calculations';
import { formValuesToInvoiceLineInput, invoiceLineToFormDefaults } from '@/domain/invoice/formMapping';
import { invoiceLineFromItem, reconcileInvoiceLineWithFieldConfig } from '@/domain/invoice/snapshot';
import { EMPTY_INVOICE_ITEM_INPUT, invoiceItemInputFromSnapshot, type InvoiceItemSnapshot } from '@/domain/invoice/types';
import { invoiceLineFormSchemaForPricingMethod } from '@/domain/invoice/validation';
import {
  describeLineMeasurement,
  getMeasurementFieldKeys,
  usesSeparateTotalMeasurement,
} from '@/domain/invoiceType/calculators';
import { INVOICE_TYPE_IDS, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import { convertMeasurement } from '@/domain/invoiceType/units';
import { EMPTY_ITEM_INPUT, type Item } from '@/domain/item/types';

const NO_MEASURES = { quantity: null, weight: null, length: null, width: null, height: null };
const base = (overrides: Partial<LineCalcInput>): LineCalcInput => ({
  ...NO_MEASURES,
  unitPrice: 10,
  discountPercent: null,
  taxPercent: null,
  ...overrides,
});

/** Calculate-mode inputs and the equivalent Enter Total inputs, per method, that all bill 24 units at the same rate. */
const EQUIVALENT_INPUTS: Record<InvoiceTypeId, { calculate: Partial<LineCalcInput>; total: Partial<LineCalcInput> }> = {
  general: { calculate: { quantity: 24 }, total: { quantity: 24 } },
  quantity: { calculate: { quantity: 24 }, total: { quantity: 24 } },
  service: { calculate: { quantity: 24 }, total: { quantity: 24 } },
  custom: { calculate: { quantity: 24 }, total: { quantity: 24 } },
  time: { calculate: { quantity: 24 }, total: { quantity: 24 } },
  weight: { calculate: { weight: 24 }, total: { weight: 24 } },
  length: { calculate: { length: 24 }, total: { length: 24 } },
  area: { calculate: { length: 4, width: 6 }, total: { totalMeasurement: 24 } },
  volume: { calculate: { length: 2, width: 3, height: 4 }, total: { totalMeasurement: 24 } },
};

describe('measurement mode — every pricing method', () => {
  it.each(INVOICE_TYPE_IDS)('%s: Calculate and Enter Total bill the same measurement identically', (method) => {
    const inputs = EQUIVALENT_INPUTS[method];
    const calculated = calculateLineTotal(base({ ...inputs.calculate, measurementMode: 'calculate' }), method);
    const direct = calculateLineTotal(base({ ...inputs.total, measurementMode: 'total' }), method);
    expect(calculated.calculatedQuantity).toBe(24);
    expect(direct).toEqual(calculated);
    expect(direct.subtotal).toBe(240);
  });

  it('only Area and Volume need a separate total; every other method reuses its one input', () => {
    expect(INVOICE_TYPE_IDS.filter(usesSeparateTotalMeasurement)).toEqual(['area', 'volume']);
    expect(getMeasurementFieldKeys('weight')).toEqual({ inputs: ['weight'], unit: 'weightUnit' });
    expect(getMeasurementFieldKeys('length')).toEqual({ inputs: ['length'], unit: 'lengthUnit' });
    expect(getMeasurementFieldKeys('time')).toEqual({ inputs: ['quantity'], unit: 'timeUnit' });
    expect(getMeasurementFieldKeys('custom')).toEqual({ inputs: ['quantity'], unit: 'unit' });
    expect(getMeasurementFieldKeys('area')).toEqual({ inputs: ['length', 'width'], unit: 'lengthUnit' });
    expect(getMeasurementFieldKeys('volume')).toEqual({ inputs: ['length', 'width', 'height'], unit: 'lengthUnit' });
  });

  it('Custom keeps its own rule (quantity × price): its descriptive weight/length fields never become the measurement', () => {
    const line = base({ quantity: 3, weight: 50, length: 9, width: 9, measurementMode: 'total', totalMeasurement: 999 });
    expect(calculateLineTotal(line, 'custom').calculatedQuantity).toBe(3);
  });
});

describe('Area: 12 × 12 and a direct 144 at the same rate', () => {
  it('both give 144 m² × 10 = 1,440', () => {
    const calculated = calculateLineTotal(base({ length: 12, width: 12, measurementMode: 'calculate' }), 'area');
    const direct = calculateLineTotal(base({ totalMeasurement: 144, measurementMode: 'total' }), 'area');
    expect(calculated.subtotal).toBe(1440);
    expect(direct.subtotal).toBe(1440);
    expect(direct).toEqual(calculated);
  });

  it('a direct total never multiplies hidden, stale dimensions', () => {
    const direct = calculateLineTotal(
      base({ length: 99, width: 99, totalMeasurement: 144, measurementMode: 'total' }),
      'area',
    );
    expect(direct.calculatedQuantity).toBe(144);
    expect(direct.subtotal).toBe(1440);
  });

  it('Calculate mode never reads a stale direct total', () => {
    const calculated = calculateLineTotal(
      base({ length: 12, width: 12, totalMeasurement: 5, measurementMode: 'calculate' }),
      'area',
    );
    expect(calculated.subtotal).toBe(1440);
  });

  it('an absent mode (every pre-feature line) is Calculate', () => {
    expect(calculateLineTotal(base({ length: 12, width: 12, totalMeasurement: 5 }), 'area').subtotal).toBe(1440);
  });
});

describe('Volume: 2 × 3 × 4 and a direct 24 at the same rate', () => {
  it('both give 24 m³ × 50 = 1,200', () => {
    const calculated = calculateLineTotal(
      base({ length: 2, width: 3, height: 4, unitPrice: 50, measurementMode: 'calculate' }),
      'volume',
    );
    const direct = calculateLineTotal(base({ totalMeasurement: 24, unitPrice: 50, measurementMode: 'total' }), 'volume');
    expect(calculated.subtotal).toBe(1200);
    expect(direct).toEqual(calculated);
  });
});

describe('measurement mode × price mode are independent', () => {
  it.each([
    ['calculate', 'unit', { length: 12, width: 12 }, 1440],
    ['total', 'unit', { totalMeasurement: 144 }, 1440],
    ['calculate', 'total', { length: 12, width: 12 }, 500],
    ['total', 'total', { totalMeasurement: 144 }, 500],
  ] as const)('%s measurement + %s price', (measurementMode, priceMode, measures, expectedSubtotal) => {
    const result = calculateLineTotal(
      base({ ...measures, measurementMode, priceMode, unitPrice: priceMode === 'total' ? 0 : 10, totalPrice: 500 }),
      'area',
    );
    // A 500 Total Item Price is never multiplied by the 144 m².
    expect(result.subtotal).toBe(expectedSubtotal);
    expect(result.calculatedQuantity).toBe(144);
  });
});

describe('discount, tax and rounding are unchanged', () => {
  it('produces the exact same rounded numbers in both modes', () => {
    const shared = { unitPrice: 10.125, discountPercent: 7.5, taxPercent: 20 };
    const calculated = calculateLineTotal(base({ ...shared, length: 12.5, width: 3.3, measurementMode: 'calculate' }), 'area');
    const direct = calculateLineTotal(base({ ...shared, totalMeasurement: 41.25, measurementMode: 'total' }), 'area');
    // 41.25 × 10.125 = 417.65625 → 417.66; −7.5% = 31.32; tax 20% of 386.34 = 77.27; total 463.61.
    expect(calculated).toEqual({ calculatedQuantity: 41.25, subtotal: 417.66, discountAmount: 31.32, taxAmount: 77.27, lineTotal: 463.61 });
    expect(direct).toEqual(calculated);
  });

  it('invoice totals sum the same whichever mode each line uses', () => {
    const lines = [
      base({ length: 12, width: 12, taxPercent: 10, measurementMode: 'calculate' }),
      base({ totalMeasurement: 144, taxPercent: 10, measurementMode: 'total' }),
    ];
    expect(calculateInvoiceTotals(lines, 'area')).toEqual({ subtotal: 2880, discountTotal: 0, taxTotal: 288, grandTotal: 3168 });
  });
});

describe('units', () => {
  it('Area/Volume totals are labelled in squared/cubed length units', () => {
    const measures = { ...NO_MEASURES, measurementMode: 'total' as const, totalMeasurement: 144 };
    expect(describeLineMeasurement('area', { ...measures, lengthUnit: 'm' })).toBe('144 m²');
    expect(describeLineMeasurement('area', { ...measures, lengthUnit: 'ft' })).toBe('144 ft²');
    expect(describeLineMeasurement('volume', { ...measures, totalMeasurement: 24, lengthUnit: 'm' })).toBe('24 m³');
  });

  it('changing the unit relabels the value — it is never silently converted (existing behaviour)', () => {
    const inM = calculateLineTotal(base({ totalMeasurement: 144, measurementMode: 'total' }), 'area');
    const inFt = calculateLineTotal(base({ totalMeasurement: 144, measurementMode: 'total' }), 'area');
    expect(inFt).toEqual(inM);
    // The explicit conversion helper is unchanged.
    expect(convertMeasurement(10, 'ft', 'm', 'length')).toBeCloseTo(3.048);
  });
});

describe('describeLineMeasurement', () => {
  it('shows the calculated breakdown for a Calculate line', () => {
    expect(describeLineMeasurement('area', { ...NO_MEASURES, length: 12, width: 12, lengthUnit: 'm' })).toBe('12 m × 12 m = 144 m²');
    expect(describeLineMeasurement('volume', { ...NO_MEASURES, length: 2, width: 3, height: 4, lengthUnit: 'm' })).toBe(
      '2 m × 3 m × 4 m = 24 m³',
    );
  });

  it('shows only the total for an Enter Total line — never its stale dimensions', () => {
    const text = describeLineMeasurement('area', {
      ...NO_MEASURES,
      length: 12,
      width: 99,
      lengthUnit: 'm',
      measurementMode: 'total',
      totalMeasurement: 144,
    });
    expect(text).toBe('144 m²');
  });

  it('keeps the single-input methods unchanged in both modes', () => {
    for (const measurementMode of ['calculate', 'total'] as const) {
      expect(describeLineMeasurement('weight', { ...NO_MEASURES, weight: 25, weightUnit: 'kg', measurementMode })).toBe('25 kg');
      expect(describeLineMeasurement('time', { ...NO_MEASURES, quantity: 8, timeUnit: 'hour', measurementMode })).toBe('8 hour');
      expect(describeLineMeasurement('general', { ...NO_MEASURES, quantity: 4, unit: 'pcs', measurementMode })).toBe('4 pcs');
    }
  });
});

describe('validation', () => {
  const areaConfig = resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] });
  const schema = invoiceLineFormSchemaForPricingMethod('area', areaConfig);
  const form = (overrides: Record<string, string>) => ({
    ...invoiceLineToFormDefaults(null),
    itemName: 'Floor',
    unitPrice: '10',
    lengthUnit: 'm',
    ...overrides,
  });
  const errorPaths = (result: ReturnType<typeof schema.safeParse>) =>
    result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));

  it('Enter Total needs only the total — no length or width', () => {
    const result = schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '144' }));
    expect(result.success).toBe(true);
    expect(result.success && result.data.totalMeasurement).toBe(144);
  });

  it('Enter Total rejects a missing, zero or invalid total', () => {
    expect(errorPaths(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '' })))).toContain('totalMeasurement');
    expect(errorPaths(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '0' })))).toContain('totalMeasurement');
    expect(errorPaths(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: 'abc' })))).toContain('totalMeasurement');
  });

  it('applies the existing precision and range rules to the total', () => {
    expect(errorPaths(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '1.1234567' })))).toContain(
      'totalMeasurement',
    );
    expect(errorPaths(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '1000000000000' })))).toContain(
      'totalMeasurement',
    );
  });

  it.each(['area', 'volume'] as const)('a typed total %s has the same 99,999,999 maximum as every other measurement (P3-09)', (method) => {
    const methodSchema = invoiceLineFormSchemaForPricingMethod(method);
    const parse = (totalMeasurement: string) =>
      methodSchema.safeParse(form({ measurementMode: 'total', totalMeasurement, unitPrice: '1' }));
    expect(parse('99999999').success).toBe(true);
    for (const over of ['99999999.01', '100000000']) {
      const result = parse(over);
      expect(result.success ? [] : result.error.issues.map((issue) => issue.message)).toEqual([
        `Total ${method} can't be more than 99,999,999.`,
      ]);
    }
  });

  it('only a total that equals the line\'s own length × width may have more than 2 decimals (TC-INV-024)', () => {
    const total = (totalMeasurement: string, dimensions: Record<string, string> = {}) =>
      schema.safeParse(form({ measurementMode: 'total', totalMeasurement, ...dimensions }));
    const carriedOver = total('7.875', { length: '3.5', width: '2.25' });
    expect(carriedOver.success && carriedOver.data.totalMeasurement).toBe(7.875);
    for (const typed of [total('7.875'), total('7.874', { length: '3.5', width: '2.25' }), total('7.875', { length: '3.5', width: 'abc' })]) {
      expect(typed.success ? [] : typed.error.issues.map((issue) => issue.message)).toEqual(['Use at most 2 decimal places']);
    }
  });

  it('Calculate mode may still multiply to more than 99,999,999 (P3-09)', () => {
    expect(schema.safeParse(form({ length: '20000', width: '10000', unitPrice: '1' })).success).toBe(true);
  });

  it('stale, invalid Calculate inputs never block an Enter Total save', () => {
    const result = schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '144', length: 'abc', width: '-' }));
    expect(result.success).toBe(true);
  });

  it('a stale, invalid total never blocks a Calculate save', () => {
    const result = schema.safeParse(form({ length: '12', width: '12', totalMeasurement: 'abc' }));
    expect(result.success).toBe(true);
  });

  it('Calculate mode still requires the dimensions, as before', () => {
    expect(errorPaths(schema.safeParse(form({ length: '', width: '12' })))).toContain('length');
  });

  it('accepts any unit picked from "All Units" (another family) as well as business-added units — units are labels only', () => {
    expect(errorPaths(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '144', lengthUnit: 'kg' })))).not.toContain(
      'lengthUnit',
    );
    expect(schema.safeParse(form({ measurementMode: 'total', totalMeasurement: '144', lengthUnit: 'rod' })).success).toBe(true);
    const weight = invoiceLineFormSchemaForPricingMethod('weight');
    expect(weight.safeParse({ ...form({}), lengthUnit: '', weight: '5', weightUnit: 'm' }).success).toBe(true);
    expect(weight.safeParse({ ...form({}), lengthUnit: '', weight: '5', weightUnit: 'kg' }).success).toBe(true);
  });

  it('single-input methods validate their one input in Enter Total mode, exactly as in Calculate mode', () => {
    const weight = invoiceLineFormSchemaForPricingMethod('weight');
    expect(weight.safeParse({ ...form({}), measurementMode: 'total', weight: '', weightUnit: 'kg' }).success).toBe(false);
    const parsed = weight.safeParse({ ...form({}), measurementMode: 'total', weight: '25', weightUnit: 'kg', totalMeasurement: '9' });
    expect(parsed.success && parsed.data.totalMeasurement).toBeNull();
  });
});

describe('form mapping and snapshots', () => {
  const areaConfig = resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] });

  it('keeps the direct total only in Enter Total mode, and the earlier dimensions for switching back', () => {
    const values = {
      ...invoiceLineToFormDefaults(null),
      itemName: 'Floor',
      description: null,
      sku: null,
      quantity: null,
      unit: null,
      weight: null,
      weightUnit: null,
      length: 12,
      width: 12,
      height: null,
      lengthUnit: 'm',
      timeUnit: null,
      priceMode: 'unit' as const,
      unitPrice: 10,
      totalPrice: null,
      discountPercent: null,
      taxPercent: null,
    };
    const direct = formValuesToInvoiceLineInput({ ...values, measurementMode: 'total', totalMeasurement: 144 }, null, areaConfig);
    expect(direct).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, length: 12, width: 12 }));
    const calculated = formValuesToInvoiceLineInput({ ...values, measurementMode: 'calculate', totalMeasurement: 144 }, null, areaConfig);
    expect(calculated).toEqual(expect.objectContaining({ measurementMode: 'calculate', totalMeasurement: null }));
  });

  it('round-trips a saved Enter Total line back into the form (reopen/edit)', () => {
    const snapshot: InvoiceItemSnapshot = {
      ...EMPTY_INVOICE_ITEM_INPUT,
      id: 'line_1',
      itemName: 'Floor',
      quantity: null,
      lengthUnit: 'ft',
      measurementMode: 'total',
      totalMeasurement: 144,
      unitPrice: 10,
      subtotal: 1440,
      discountAmount: 0,
      taxAmount: 0,
      lineTotal: 1440,
    };
    const input = invoiceItemInputFromSnapshot(snapshot);
    expect(input).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144 }));
    expect(invoiceLineToFormDefaults(input)).toEqual(
      expect.objectContaining({ measurementMode: 'total', totalMeasurement: '144', lengthUnit: 'ft' }),
    );
    expect(calculateLineTotal(toLineCalcInput(input), 'area').subtotal).toBe(1440);
  });

  it('a line added from the catalog starts in Calculate mode from the item’s own dimensions', () => {
    const item: Item = { ...EMPTY_ITEM_INPUT, id: 'i1', name: 'Tile', invoiceTypeId: 'area', length: 3, width: 2, defaultPrice: 5, createdAt: '', updatedAt: '' };
    const line = invoiceLineFromItem(item, areaConfig);
    expect(line).toEqual(expect.objectContaining({ measurementMode: 'calculate', totalMeasurement: null, length: 3, width: 2 }));
  });

  it('switching to a method without a separate total never carries a stale one across', () => {
    const generalConfig = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const line = { ...EMPTY_INVOICE_ITEM_INPUT, measurementMode: 'total' as const, totalMeasurement: 144 };
    expect(reconcileInvoiceLineWithFieldConfig(line, generalConfig).totalMeasurement).toBeNull();
  });
});

import { invoiceLineFormSchemaForPricingMethod } from '../validation';

/**
 * QA BUG-02 regression (QA_INVOICE_TEST_EVIDENCE V-06/07/08/10/20/21): every
 * invalid input must be rejected with one message naming the actual problem,
 * never with a second, wrong "This line's total can't be more than …" error.
 */
const TOTAL_TOO_LARGE = "This line's total can't be more than 9,999,999,999.99.";

const base = {
  itemName: 'Widget',
  quantity: '1',
  unit: 'pcs',
  weightUnit: 'kg',
  lengthUnit: 'm',
  timeUnit: 'hour',
  unitPrice: '100',
  discountPercent: '',
  taxPercent: '',
};

function issues(values: Record<string, string>, method: Parameters<typeof invoiceLineFormSchemaForPricingMethod>[0] = 'general') {
  const result = invoiceLineFormSchemaForPricingMethod(method).safeParse({ ...base, ...values });
  if (result.success) {
    return null;
  }
  return result.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
}

describe('invoice line validation messages (QA BUG-02)', () => {
  it.each([
    ['negative quantity', { quantity: '-5' }, 'quantity', "Quantity can't be negative."],
    ['malformed decimal 1..5', { quantity: '1..5' }, 'quantity', 'Enter a valid quantity.'],
    ['non-numeric quantity', { quantity: 'abc' }, 'quantity', 'Enter a valid quantity.'],
    ['comma thousands 1,000 (M-09 message)', { quantity: '1,000' }, 'quantity', "Don't use thousands separators — enter 1000, not 1,000."],
    ['discount over 100%', { discountPercent: '101' }, 'discountPercent', 'Enter a percentage between 0 and 100.'],
    ['non-numeric discount', { discountPercent: 'abc' }, 'discountPercent', 'Enter a percentage between 0 and 100.'],
    ['negative discount', { discountPercent: '-5' }, 'discountPercent', 'Enter a percentage between 0 and 100.'],
    ['tax over 100%', { taxPercent: '150' }, 'taxPercent', 'Enter a percentage between 0 and 100.'],
    ['non-numeric unit price', { unitPrice: 'abc' }, 'unitPrice', 'Enter a valid unit price.'],
    ['negative unit price', { unitPrice: '-20' }, 'unitPrice', "Unit price can't be negative."],
    ['empty unit price', { unitPrice: '' }, 'unitPrice', 'Enter a valid unit price.'],
    ['empty required quantity', { quantity: '' }, 'quantity', 'Quantity is required.'],
    ['zero quantity', { quantity: '0' }, 'quantity', 'Enter a quantity greater than 0.'],
    ['3 decimal places (M-09)', { quantity: '1.234' }, 'quantity', 'Use at most 2 decimal places'],
    ['quantity over the limit', { quantity: '100000000' }, 'quantity', "Quantity can't be more than 99,999,999."],
    ['unit price with 3 decimals (M-09)', { unitPrice: '1.123' }, 'unitPrice', 'Use at most 2 decimal places'],
  ])('%s: rejected with exactly one correct message', (_name, values, path, message) => {
    expect(issues(values)).toEqual([{ path, message }]);
  });

  it('never reports the line total as too large while another field is invalid', () => {
    const invalidInputs: Record<string, string>[] = [
      { quantity: '-5' },
      { quantity: '1..5' },
      { quantity: 'abc' },
      { quantity: '1,000' },
      { discountPercent: '101' },
      { discountPercent: 'abc' },
      { unitPrice: 'abc' },
      { unitPrice: '-1' },
      { taxPercent: '-3' },
    ];
    for (const values of invalidInputs) {
      const found = issues(values);
      expect(found).not.toBeNull();
      expect(found!.map((issue) => issue.message)).not.toContain(TOTAL_TOO_LARGE);
    }
  });

  it('negative and malformed measurements on measured methods report the field, not the total', () => {
    expect(issues({ weight: '-2' }, 'weight')).toEqual([{ path: 'weight', message: "Weight can't be negative." }]);
    expect(issues({ length: '2..5', width: '3' }, 'area')).toEqual([{ path: 'length', message: 'Enter a valid length.' }]);
    expect(issues({ quantity: '-1' }, 'time')).toEqual([{ path: 'quantity', message: "Duration can't be negative." }]);
  });

  it('still rejects a genuinely too-large line total once every input is valid (limit not weakened)', () => {
    // 99,999,999 × 101 = 10,099,999,899 > 9,999,999,999.99 (QA V-23).
    expect(issues({ quantity: '99999999', unitPrice: '101' })).toEqual([{ path: 'unitPrice', message: TOTAL_TOO_LARGE }]);
    // 99,999,999 × 99,999,999 m² is over the calculated-area limit (QA V-30).
    expect(issues({ length: '99999999', width: '99999999', unitPrice: '1' }, 'area')).toEqual([
      { path: 'length', message: "The calculated area can't be more than 999,999,999,999." },
    ]);
  });

  it('accepts the boundary values and leaves valid results unchanged', () => {
    // 99,999,999 × 99.99 = 9,998,999,900.01 is within the limit (QA V-24).
    const atLimit = invoiceLineFormSchemaForPricingMethod('general').safeParse({ ...base, quantity: '99999999', unitPrice: '99.99' });
    expect(atLimit.success).toBe(true);
    const fullDiscount = invoiceLineFormSchemaForPricingMethod('general').safeParse({ ...base, discountPercent: '100', taxPercent: '0' });
    expect(fullDiscount.success).toBe(true);
    if (fullDiscount.success) {
      expect(fullDiscount.data.discountPercent).toBe(100);
      expect(fullDiscount.data.taxPercent).toBe(0);
      expect(fullDiscount.data.quantity).toBe(1);
      expect(fullDiscount.data.unitPrice).toBe(100);
    }
    const freeLine = invoiceLineFormSchemaForPricingMethod('general').safeParse({ ...base, unitPrice: '0' });
    expect(freeLine.success).toBe(true);
  });
});

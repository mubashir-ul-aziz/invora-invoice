import { itemFormSchema } from '@/domain/item/validation';
import { paymentFormSchema } from '@/domain/payment/validation';

import { invoiceLineFormSchemaForPricingMethod } from '../validation';

/** BUG-06 — every money, quantity and measurement input, and each line's calculated result, has a defined limit. */

function lineValues(overrides: Record<string, string> = {}) {
  return {
    itemName: 'Widget',
    description: '',
    sku: '',
    quantity: '1',
    unit: 'pcs',
    weight: '',
    weightUnit: 'kg',
    length: '',
    width: '',
    height: '',
    lengthUnit: 'm',
    timeUnit: 'hour',
    priceMode: 'unit' as const,
    unitPrice: '10',
    totalPrice: '',
    discountPercent: '',
    taxPercent: '',
    ...overrides,
  };
}

type ParseResult = { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } };

function messageFor(result: ParseResult, field: string) {
  return result.success ? undefined : result.error?.issues.find((issue) => issue.path[0] === field)?.message;
}

describe('invoice line limits (BUG-06)', () => {
  const general = invoiceLineFormSchemaForPricingMethod('general');

  it('rejects QA\'s 10000000000000000.01 and 1e21 unit prices instead of losing digits or showing exponents', () => {
    expect(messageFor(general.safeParse(lineValues({ unitPrice: '10000000000000000.01' })), 'unitPrice')).toBe(
      "Unit price can't be more than 9,999,999,999.99.",
    );
    expect(messageFor(general.safeParse(lineValues({ unitPrice: '1000000000000000000000' })), 'unitPrice')).toBe(
      "Unit price can't be more than 9,999,999,999.99.",
    );
  });

  it('accepts the largest single-line amount; a third decimal is rejected (M-09)', () => {
    const max = general.safeParse(lineValues({ unitPrice: '9999999999.99' }));
    expect(max.success).toBe(true);
    expect(messageFor(general.safeParse(lineValues({ quantity: '2', unitPrice: '12.345' })), 'unitPrice')).toBe('Use at most 2 decimal places');
    const subCent = general.safeParse(lineValues({ quantity: '2', unitPrice: '12,34' }));
    expect(subCent.success && subCent.data.unitPrice).toBe(12.34);
  });

  it('validates the calculated line total, not just each input', () => {
    // Each input is within range, but 2 × 9,999,999,999.99 isn't.
    expect(messageFor(general.safeParse(lineValues({ quantity: '2', unitPrice: '9999999999.99' })), 'unitPrice')).toBe(
      "This line's total can't be more than 9,999,999,999.99.",
    );
    // Tax pushes an in-range subtotal over the limit.
    expect(
      messageFor(general.safeParse(lineValues({ unitPrice: '9999999999.99', taxPercent: '10' })), 'unitPrice'),
    ).toBe("This line's total can't be more than 9,999,999,999.99.");
    // A total-priced line reports against the Total Item Price field.
    const totalMode = general.safeParse(
      lineValues({ priceMode: 'total', unitPrice: '', totalPrice: '9999999999.99', taxPercent: '20' }) as never,
    );
    expect(messageFor(totalMode, 'totalPrice')).toBe("This line's total can't be more than 9,999,999,999.99.");
  });

  it('limits quantity and its decimal places', () => {
    expect(general.safeParse(lineValues({ quantity: '99999999', unitPrice: '1' })).success).toBe(true);
    expect(messageFor(general.safeParse(lineValues({ quantity: '100000000' })), 'quantity')).toBe(
      "Quantity can't be more than 99,999,999.",
    );
    expect(messageFor(general.safeParse(lineValues({ quantity: '1.234' })), 'quantity')).toBe(
      'Use at most 2 decimal places',
    );
  });

  it('limits measurements and the calculated area/volume', () => {
    const area = invoiceLineFormSchemaForPricingMethod('area');
    expect(messageFor(area.safeParse(lineValues({ length: '100000000', width: '1' })), 'length')).toBe(
      "Length can't be more than 99,999,999.",
    );
    expect(messageFor(area.safeParse(lineValues({ length: '1000000', width: '1000000', unitPrice: '0.01' })), 'length')).toBe(
      "The calculated area can't be more than 999,999,999,999.",
    );
    const volume = invoiceLineFormSchemaForPricingMethod('volume');
    expect(
      messageFor(volume.safeParse(lineValues({ length: '10000', width: '10000', height: '10000', unitPrice: '0.01' })), 'length'),
    ).toBe("The calculated volume can't be more than 999,999,999,999.");
    expect(volume.safeParse(lineValues({ length: '2.5', width: '1.2', height: '0.75', unitPrice: '40' })).success).toBe(true);
  });

  it('limits the duration of a time line', () => {
    const time = invoiceLineFormSchemaForPricingMethod('time');
    expect(messageFor(time.safeParse(lineValues({ quantity: '100000000' })), 'quantity')).toBe(
      "Duration can't be more than 99,999,999.",
    );
  });
});

describe('catalog item limits (BUG-06)', () => {
  const item = (overrides: Record<string, string>) => ({
    name: 'Pipe',
    description: '',
    sku: '',
    unit: '',
    priceMode: 'unit' as const,
    defaultPrice: '10',
    taxRate: '',
    weight: '',
    weightUnit: '',
    length: '',
    width: '',
    height: '',
    lengthUnit: '',
    invoiceTypeId: 'general' as const,
    ...overrides,
  });

  it('limits the default price and its decimals', () => {
    expect(messageFor(itemFormSchema.safeParse(item({ defaultPrice: '10000000000' })), 'defaultPrice')).toBe(
      "Price can't be more than 9,999,999,999.99.",
    );
    expect(messageFor(itemFormSchema.safeParse(item({ defaultPrice: '1.23456' })), 'defaultPrice')).toBe(
      'Use at most 2 decimal places',
    );
    expect(itemFormSchema.safeParse(item({ defaultPrice: '12,34' })).success).toBe(true);
  });

  it('limits measurements', () => {
    expect(
      messageFor(itemFormSchema.safeParse(item({ invoiceTypeId: 'weight' as never, weight: '100000000' })), 'weight'),
    ).toBe("Weight can't be more than 99,999,999.");
  });
});

describe('payment limits (BUG-06)', () => {
  const payment = (amount: string) => ({ amount, paymentDate: '2026-06-05', method: 'cash', reference: '', notes: '' });

  it('accepts up to 9,999,999,999.99 with at most 2 decimals', () => {
    expect(paymentFormSchema.safeParse(payment('9999999999.99')).success).toBe(true);
    expect(messageFor(paymentFormSchema.safeParse(payment('10000000000')), 'amount')).toBe(
      "Amount can't be more than 9,999,999,999.99.",
    );
    expect(messageFor(paymentFormSchema.safeParse(payment('100.001')), 'amount')).toBe(
      'Use at most 2 decimal places',
    );
  });
});

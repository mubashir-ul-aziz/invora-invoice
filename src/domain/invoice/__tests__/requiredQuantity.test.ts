import { calculateLineTotal } from '../calculations';
import { formValuesToInvoiceLineInput } from '../formMapping';
import { invoiceLineFormSchemaForPricingMethod } from '../validation';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';

/**
 * BUG-05 — a cleared required Quantity must be rejected with "Quantity is
 * required." instead of being saved (and billed) as 1. Only applies where the
 * selected pricing method's resolved field set actually includes Quantity.
 */

function lineValues(overrides: Record<string, string> = {}) {
  return {
    itemName: 'Widget',
    description: '',
    sku: '',
    quantity: '',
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

function quantityMessage(result: ReturnType<ReturnType<typeof invoiceLineFormSchemaForPricingMethod>['safeParse']>) {
  return result.success ? undefined : result.error.issues.find((issue) => issue.path[0] === 'quantity')?.message;
}

const CUSTOM_WITH_QUANTITY = resolveInvoiceFieldConfig({
  invoiceTypeId: 'custom',
  customFieldKeys: ['itemName', 'quantity', 'unitPrice', 'tax'],
});
const CUSTOM_WITHOUT_QUANTITY = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'unitPrice'] });

describe('required quantity (BUG-05)', () => {
  it.each(['general', 'quantity', 'service'] as const)('%s: an empty quantity is "Quantity is required."', (method) => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: method, customFieldKeys: [] });
    const result = invoiceLineFormSchemaForPricingMethod(method, config).safeParse(lineValues({ quantity: '' }));
    expect(quantityMessage(result)).toBe('Quantity is required.');
  });

  it('general: whitespace-only quantity is also required, not 1', () => {
    const result = invoiceLineFormSchemaForPricingMethod('general').safeParse(lineValues({ quantity: '   ' }));
    expect(quantityMessage(result)).toBe('Quantity is required.');
  });

  it('keeps the existing messages for zero and malformed quantities', () => {
    const schema = invoiceLineFormSchemaForPricingMethod('general');
    expect(quantityMessage(schema.safeParse(lineValues({ quantity: '0' })))).toBe('Enter a quantity greater than 0.');
    // '1,5' is read as 1.5 since M-09; malformed text still gets the existing message.
    expect(quantityMessage(schema.safeParse(lineValues({ quantity: '1,5' })))).toBeUndefined();
    expect(quantityMessage(schema.safeParse(lineValues({ quantity: '1..5' })))).toBe('Enter a valid quantity.');
  });

  it('preserves valid decimal quantities through validation and mapping', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });
    const result = invoiceLineFormSchemaForPricingMethod('general', config).safeParse(lineValues({ quantity: '2.75' }));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(formValuesToInvoiceLineInput(result.data, null, config).quantity).toBe(2.75);
    }
  });

  it('custom with Quantity in its field set: empty quantity is required', () => {
    const result = invoiceLineFormSchemaForPricingMethod('custom', CUSTOM_WITH_QUANTITY).safeParse(lineValues({ quantity: '' }));
    expect(quantityMessage(result)).toBe('Quantity is required.');
  });

  it('custom without Quantity: no quantity is required and the line is still one of that item', () => {
    const result = invoiceLineFormSchemaForPricingMethod('custom', CUSTOM_WITHOUT_QUANTITY).safeParse(lineValues({ quantity: '' }));
    expect(result.success).toBe(true);
    if (result.success) {
      const input = formValuesToInvoiceLineInput(result.data, null, CUSTOM_WITHOUT_QUANTITY);
      expect(input.quantity).toBeNull();
      expect(calculateLineTotal(input, 'custom').subtotal).toBe(10);
    }
  });

  it('does not require quantity for measurement methods that don\'t use it', () => {
    const result = invoiceLineFormSchemaForPricingMethod('weight').safeParse(lineValues({ quantity: '', weight: '2' }));
    expect(result.success).toBe(true);
  });

  it('time keeps its existing duration rule', () => {
    const result = invoiceLineFormSchemaForPricingMethod('time').safeParse(lineValues({ quantity: '' }));
    expect(quantityMessage(result)).toBe('Enter a duration greater than 0.');
  });

  it('existing saved lines with no stored quantity still calculate as one item (compatibility)', () => {
    const legacy = { quantity: null, priceMode: 'unit' as const, unitPrice: 25, totalPrice: null, discountPercent: null, taxPercent: null };
    expect(calculateLineTotal(legacy, 'custom').subtotal).toBe(25);
    expect(calculateLineTotal(legacy, 'general').subtotal).toBe(25);
  });
});

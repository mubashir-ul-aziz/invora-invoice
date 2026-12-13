import { newInvoiceLineFormDefaults } from '@/domain/invoice/formMapping';
import { blankInvoiceLine } from '@/domain/invoice/snapshot';
import { invoiceLineFormSchemaForPricingMethod } from '@/domain/invoice/validation';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import { itemToFormDefaults } from '@/domain/item/formMapping';
import { itemFormSchema } from '@/domain/item/validation';
import { paymentToFormDefaults } from '@/domain/payment/formMapping';
import { settingsToFormDefaults } from '@/domain/business/formMapping';

const GENERAL = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });

describe('M-08: numeric inputs open empty, never pre-filled with a number', () => {
  it('a new invoice line has no quantity, price or discount — only the business default tax', () => {
    const defaults = newInvoiceLineFormDefaults(blankInvoiceLine(GENERAL, 20));
    expect(defaults.quantity).toBe('');
    expect(defaults.unitPrice).toBe('');
    expect(defaults.totalPrice).toBe('');
    expect(defaults.discountPercent).toBe('');
    expect(defaults.taxPercent).toBe('20');
  });

  it('a new line left empty fails validation on its required numbers', () => {
    const defaults = { ...newInvoiceLineFormDefaults(blankInvoiceLine(GENERAL)), itemName: 'Widget' };
    const result = invoiceLineFormSchemaForPricingMethod('general', GENERAL).safeParse(defaults);
    expect(result.success).toBe(false);
    const paths = result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(expect.arrayContaining(['quantity', 'unit', 'unitPrice']));
  });

  it('an empty discount maps to "not set" (null), not 0', () => {
    const defaults = {
      ...newInvoiceLineFormDefaults(blankInvoiceLine(GENERAL)),
      itemName: 'Widget',
      unit: 'pcs',
      quantity: '2',
      unitPrice: '5',
    };
    const result = invoiceLineFormSchemaForPricingMethod('general', GENERAL).safeParse(defaults);
    expect(result.success).toBe(true);
    expect(result.success && result.data.discountPercent).toBeNull();
  });

  it('a new item has an empty price, which is required', () => {
    const defaults = { ...itemToFormDefaults(null), name: 'Widget' };
    expect(defaults.defaultPrice).toBe('');
    expect(itemFormSchema.safeParse(defaults).success).toBe(false);
  });

  it('a new payment amount and the never-saved default tax rate are empty', () => {
    expect(paymentToFormDefaults(null).amount).toBe('');
    expect(settingsToFormDefaults(null).defaultTaxRate).toBe('');
  });
});

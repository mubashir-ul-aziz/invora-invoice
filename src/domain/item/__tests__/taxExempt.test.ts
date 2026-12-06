import { blankInvoiceLine, invoiceLineFromItem } from '@/domain/invoice/snapshot';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';

import { formValuesToItemInput, itemToFormDefaults } from '../formMapping';
import type { Item } from '../types';
import { itemFormSchema } from '../validation';

const GENERAL = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });

const ITEM: Item = {
  id: 'item_1',
  name: 'Book',
  description: null,
  sku: null,
  unit: null,
  defaultPrice: 10,
  taxRate: null,
  weight: null,
  weightUnit: null,
  length: null,
  width: null,
  height: null,
  lengthUnit: null,
  invoiceTypeId: 'general',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('item tax: Exempt is stored explicitly (M-22)', () => {
  it('an exempt item is never charged the business default tax; "not set" still is', () => {
    expect(invoiceLineFromItem({ ...ITEM, taxRate: 0, taxExempt: true }, GENERAL, 20).taxPercent).toBe(0);
    expect(invoiceLineFromItem({ ...ITEM, taxRate: null }, GENERAL, 20).taxPercent).toBe(20);
    expect(invoiceLineFromItem({ ...ITEM, taxRate: 0 }, GENERAL, 20).taxPercent).toBe(0);
    expect(blankInvoiceLine(GENERAL, 20).taxPercent).toBe(20);
  });

  it('the form keeps Exempt apart from an empty rate and from 0%', () => {
    const base = { ...itemToFormDefaults(null), name: 'Book', defaultPrice: '10' };
    const exempt = itemFormSchema.parse({ ...base, taxRate: '', taxExempt: true });
    expect(formValuesToItemInput(exempt)).toMatchObject({ taxRate: 0, taxExempt: true });
    const notSet = itemFormSchema.parse({ ...base, taxRate: '' });
    expect(formValuesToItemInput(notSet)).toMatchObject({ taxRate: null, taxExempt: false });
    const zero = itemFormSchema.parse({ ...base, taxRate: '0' });
    expect(formValuesToItemInput(zero)).toMatchObject({ taxRate: 0, taxExempt: false });
  });

  it('an exempt item opens with Exempt selected, not its stored 0', () => {
    expect(itemToFormDefaults({ ...ITEM, taxRate: 0, taxExempt: true })).toMatchObject({ taxRate: '', taxExempt: true });
    expect(itemToFormDefaults({ ...ITEM, taxRate: 0 })).toMatchObject({ taxRate: '0', taxExempt: false });
  });

  it('a new item is pre-filled with the business default tax rate', () => {
    expect(itemToFormDefaults(null, 7.5).taxRate).toBe('7.5');
    expect(itemToFormDefaults(null).taxRate).toBe('');
    // An existing item keeps its own rate.
    expect(itemToFormDefaults({ ...ITEM, taxRate: 5 }, 7.5).taxRate).toBe('5');
  });
});

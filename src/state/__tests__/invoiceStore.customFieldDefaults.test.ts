import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { DEFAULT_CUSTOM_FIELD_KEYS, draftCustomFieldKeys, resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';

import { useInvoiceDraftStore } from '../invoiceDraftStore';
import { createInvoiceStore } from '../invoiceStore';

function customInput(overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'custom',
    issueDate: '2026-06-01',
    dueDate: '2099-01-01',
    notes: null,
    terms: null,
    items: [
      { ...EMPTY_INVOICE_ITEM_INPUT, pricingMethodId: 'custom', itemName: 'Consulting', quantity: 3, unitPrice: 100, taxPercent: 10 },
    ],
    ...overrides,
  };
}

async function freshInstall() {
  const business = new InMemoryBusinessRepository();
  await business.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT });
  const invoices = new InMemoryInvoiceRepository();
  const store = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository());
  return { business, invoices, store };
}

describe('Custom invoices on a fresh install (BUG-04)', () => {
  it('freeze the default field set, calculate quantity and tax, and reopen/edit with the same fields', async () => {
    const { business, store } = await freshInstall();
    // Custom has never been configured: no selection, or a fixed method with no custom keys.
    expect((await business.getInvoiceTypeSelection())?.customFieldKeys ?? []).toEqual([]);

    const created = await store.getState().create(customInput());
    expect(created.customFieldKeys).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);

    const reopened = await store.getState().getDetail(created.id);
    expect(reopened?.invoice.customFieldKeys).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);
    // 3 × 100 = 300, + 10% tax = 330.
    expect(reopened?.totals.subtotal).toBe(300);
    expect(reopened?.totals.grandTotal).toBe(330);

    useInvoiceDraftStore.getState().startEdit(reopened!.invoice, null);
    const keys = draftCustomFieldKeys(useInvoiceDraftStore.getState(), await business.getInvoiceTypeSelection());
    const fields = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: keys }).fields.map((f) => f.key);
    expect(fields).toEqual(['itemName', 'quantity', 'unitPrice', 'tax']);
    expect(useInvoiceDraftStore.getState().items[0].quantity).toBe(3);
    expect(useInvoiceDraftStore.getState().items[0].taxPercent).toBe(10);
  });

  it('freezes an intentional saved selection instead of the defaults', async () => {
    const { business, store } = await freshInstall();
    await business.saveInvoiceTypeSelection({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'unitPrice'] });

    const created = await store.getState().create(customInput());
    expect(created.customFieldKeys).toEqual(['itemName', 'unitPrice']);
  });

  it('an invoice already frozen with an empty field set keeps it when reopened for editing', async () => {
    const { invoices, business } = await freshInstall();
    // An invoice saved before this fix: snapshot frozen as `[]`.
    const legacy = await invoices.create('INV-OLD-1', {
      ...customInput({ items: [{ ...EMPTY_INVOICE_ITEM_INPUT, pricingMethodId: 'custom', itemName: 'Old', quantity: null, unitPrice: 40 }] }),
      customFieldKeys: [],
    });

    useInvoiceDraftStore.getState().startEdit(legacy, null);
    const keys = draftCustomFieldKeys(useInvoiceDraftStore.getState(), await business.getInvoiceTypeSelection());
    const fields = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: keys }).fields.map((f) => f.key);
    expect(fields).toEqual(['itemName', 'unitPrice']);
    expect((await invoices.getById(legacy.id))?.customFieldKeys).toEqual([]);
  });

  it('duplicating starts a new invoice with the current resolved fields, not the old snapshot', async () => {
    const { invoices, business } = await freshInstall();
    const legacy = await invoices.create('INV-OLD-2', { ...customInput(), customFieldKeys: [] });

    useInvoiceDraftStore.getState().startDuplicate(legacy, null);
    expect(draftCustomFieldKeys(useInvoiceDraftStore.getState(), await business.getInvoiceTypeSelection())).toEqual(
      DEFAULT_CUSTOM_FIELD_KEYS,
    );
  });
});

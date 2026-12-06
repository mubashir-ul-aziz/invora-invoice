import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { settingsWithTemplate, formValuesToProfileInput, profileToFormDefaults } from '@/domain/business/formMapping';
import { businessProfileFormSchema } from '@/domain/business/validation';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';

import { createInvoiceStore } from '../invoiceStore';

function makeInput(): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: null,
    notes: null,
    terms: null,
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 1, unitPrice: 10 }],
  };
}

/** M-02 — saving settings/profile from a stale screen can never move the invoice counter backwards. */
describe('stale "next invoice number" writes (M-02)', () => {
  it('create 3, delete INV-03, save Invoice Settings and Business profile from stale data: the next invoice is INV-04', async () => {
    const business = new InMemoryBusinessRepository();
    await business.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme' });
    // Both forms were opened (and their stores loaded) before any invoice existed.
    const staleSettings = await business.getInvoiceSettings();
    const staleProfile = await business.getProfile();

    const invoices = new InMemoryInvoiceRepository();
    const onCreated = jest.fn();
    const store = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository(), null, onCreated);
    await store.getState().create(makeInput());
    await store.getState().create(makeInput());
    const third = await store.getState().create(makeInput());
    expect(third.invoiceNumber).toBe('INV-03');
    expect(onCreated).toHaveBeenCalledTimes(3);
    await store.getState().remove(third.id);

    await business.saveInvoiceSettings(settingsWithTemplate(staleSettings, 'modern'));
    const parsed = businessProfileFormSchema.parse(profileToFormDefaults(staleProfile));
    await business.saveProfile(formValuesToProfileInput(parsed));

    expect((await store.getState().create(makeInput())).invoiceNumber).toBe('INV-04');
  });
});

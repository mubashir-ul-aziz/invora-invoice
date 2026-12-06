import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import type { PaymentTotalsRepository } from '@/data/paymentTotals/PaymentTotalsRepository';
import { InvoiceHasPaymentsError } from '@/domain/invoice/errors';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';

import { createInvoiceStore } from '../invoiceStore';

const INPUT: InvoiceInput = {
  customerId: 'cust_1',
  customerName: 'Acme Co',
  invoiceTypeId: 'general',
  issueDate: '2026-06-01',
  dueDate: null,
  notes: null,
  terms: null,
  items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 1, unitPrice: 50 }],
};

function totals(paid: Record<string, number>): PaymentTotalsRepository {
  return {
    getTotalPaid: async (id) => paid[id] ?? 0,
    getTotalPaidForInvoices: async (ids) => Object.fromEntries(ids.map((id) => [id, paid[id] ?? 0])),
  };
}

describe('invoiceStore.remove (M-10)', () => {
  it('refuses to delete an invoice with recorded payments, and deletes one without', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const withPayment = await invoices.create('INV-1', INPUT);
    const unpaid = await invoices.create('INV-2', INPUT);
    const store = createInvoiceStore(invoices, new InMemoryBusinessRepository(), totals({ [withPayment.id]: 20 }));

    await expect(store.getState().remove(withPayment.id)).rejects.toBeInstanceOf(InvoiceHasPaymentsError);
    expect(await invoices.getById(withPayment.id)).not.toBeNull();

    await store.getState().remove(unpaid.id);
    expect(await invoices.getById(unpaid.id)).toBeNull();
  });
});

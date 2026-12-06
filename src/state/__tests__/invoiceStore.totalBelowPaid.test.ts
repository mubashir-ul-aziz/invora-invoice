import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import type { PaymentTotalsRepository } from '@/data/paymentTotals/PaymentTotalsRepository';
import { InvoiceTotalBelowPaidError } from '@/domain/invoice/errors';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';

import { createInvoiceStore } from '../invoiceStore';

const line = (unitPrice: number) => ({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 1, unitPrice });
const INPUT: InvoiceInput = {
  customerId: 'cust_1',
  customerName: 'Acme Co',
  invoiceTypeId: 'general',
  issueDate: '2026-06-01',
  dueDate: null,
  notes: null,
  terms: null,
  items: [line(100)],
};

function paidTotals(paid: Record<string, number>): PaymentTotalsRepository {
  return {
    getTotalPaid: async (id) => paid[id] ?? 0,
    getTotalPaidForInvoices: async (ids) => Object.fromEntries(ids.map((id) => [id, paid[id] ?? 0])),
  };
}

const edit = (unitPrice: number) => ({ issueDate: '2026-06-01', dueDate: null, notes: null, terms: null, items: [line(unitPrice)] });

describe('invoiceStore.update below the amount paid (M-15)', () => {
  it('refuses an edit that drops the total below what has been paid, and saves nothing', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const created = await invoices.create('INV-1', INPUT);
    const store = createInvoiceStore(invoices, new InMemoryBusinessRepository(), paidTotals({ [created.id]: 60 }));

    const attempt = store.getState().update(created.id, edit(50));
    await expect(attempt).rejects.toBeInstanceOf(InvoiceTotalBelowPaidError);
    await expect(store.getState().update(created.id, edit(50))).rejects.toMatchObject({ amountPaid: 60 });
    expect((await invoices.getById(created.id))?.items[0].unitPrice).toBe(100);
  });

  it('allows an edit down to exactly the amount paid, or any edit when nothing is paid', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const paid = await invoices.create('INV-1', INPUT);
    const unpaid = await invoices.create('INV-2', INPUT);
    const store = createInvoiceStore(invoices, new InMemoryBusinessRepository(), paidTotals({ [paid.id]: 60 }));

    await store.getState().update(paid.id, edit(60));
    expect((await invoices.getById(paid.id))?.items[0].unitPrice).toBe(60);
    await store.getState().update(unpaid.id, edit(10));
    expect((await invoices.getById(unpaid.id))?.items[0].unitPrice).toBe(10);
  });
});

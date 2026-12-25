import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';

import { createCustomerStore } from '../customerStore';
import { createInvoiceStore } from '../invoiceStore';
import { createPaymentStore } from '../paymentStore';

const INVOICE: InvoiceInput = {
  customerId: 'cust_1',
  customerName: 'Acme Co',
  invoiceTypeId: 'general',
  issueDate: '2026-06-01',
  dueDate: '2099-01-01',
  notes: null,
  terms: null,
  items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 50 }],
};

const invoiceStore = () =>
  createInvoiceStore(new InMemoryInvoiceRepository(), new InMemoryBusinessRepository(), new ZeroPaymentTotalsRepository());

describe('invoice list reload', () => {
  it('shows a spinner for the first load only', async () => {
    const store = invoiceStore();
    const first = store.getState().load();
    expect(store.getState().status).toBe('loading');
    await first;
    await store.getState().create(INVOICE);

    const again = store.getState().load();
    expect(store.getState().status).toBe('ready');
    expect(store.getState().entries).toHaveLength(1);
    await again;
    expect(store.getState().status).toBe('ready');
  });

  it('never keeps one customer’s invoices on screen while another’s load', async () => {
    const store = invoiceStore();
    await store.getState().create(INVOICE);

    const scoped = store.getState().setFilter({ customerId: 'cust_2' });
    expect(store.getState().status).toBe('loading');
    await scoped;
    expect(store.getState().entries).toEqual([]);
  });

  it('does not report an empty search result as "no invoices" once the search is cleared', async () => {
    const store = invoiceStore();
    await store.getState().create(INVOICE);
    await store.getState().setFilter({ searchText: 'no such invoice' });
    expect(store.getState().entries).toEqual([]);

    const cleared = store.getState().setFilter({ searchText: '' });
    expect(store.getState().status).toBe('loading');
    await cleared;
    expect(store.getState().entries).toHaveLength(1);
  });
});

describe('customer list reload', () => {
  it('keeps the list on screen, except when it was only empty because of a search', async () => {
    const store = createCustomerStore(new InMemoryCustomerRepository());
    const first = store.getState().load();
    expect(store.getState().status).toBe('loading');
    await first;
    await store.getState().create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });

    const again = store.getState().load();
    expect(store.getState().status).toBe('ready');
    await again;

    await store.getState().setFilter({ searchText: 'nobody' });
    const cleared = store.getState().setFilter({ searchText: '' });
    expect(store.getState().status).toBe('loading');
    await cleared;
    expect(store.getState().customers).toHaveLength(1);
  });
});

describe('payment changes', () => {
  it('announce every create, update and delete, so the invoice list can refresh', async () => {
    const onChanged = jest.fn();
    const store = createPaymentStore(new InMemoryPaymentRepository(), onChanged);
    const payment = {
      invoiceId: 'inv_1',
      invoiceNumber: 'INV-1',
      customerId: 'cust_1',
      customerName: 'Acme Co',
      amount: 300,
      paymentDate: '2026-06-05',
      method: 'cash' as const,
      reference: null,
      notes: null,
    };
    const created = await store.getState().create(payment);
    expect(onChanged).toHaveBeenCalledTimes(1);
    await store.getState().update(created.id, { ...payment, amount: 200 });
    expect(onChanged).toHaveBeenCalledTimes(2);
    await store.getState().remove(created.id);
    expect(onChanged).toHaveBeenCalledTimes(3);
  });
});

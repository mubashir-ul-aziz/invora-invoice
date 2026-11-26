/**
 * Read-only mode after Sign Out, enforced by the business stores themselves
 * (`assertBusinessWritable`). While locked, every create/update/cancel/delete
 * is refused BEFORE the repository is called, so nothing is written; viewing
 * still works. Unlocked (guest who never signed in, or signed in), the stores
 * behave exactly as before.
 */
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { EMPTY_ITEM_INPUT } from '@/domain/item/types';
import type { PaymentInput } from '@/domain/payment/types';

import { createBusinessProfileStore } from '../businessProfileStore';
import { ReadOnlyModeError, isBusinessDataReadOnly, setBusinessReadOnlySource } from '../businessWriteGuard';
import { createCustomerStore } from '../customerStore';
import { createInvoiceStore } from '../invoiceStore';
import { createItemStore } from '../itemStore';
import { createPaymentStore } from '../paymentStore';

const invoiceInput: InvoiceInput = {
  customerId: 'cust_1',
  customerName: 'Acme Co',
  invoiceTypeId: 'general',
  issueDate: '2026-06-01',
  dueDate: '2099-01-01',
  notes: null,
  terms: null,
  items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 50 }],
};

const paymentInput: PaymentInput = {
  invoiceId: 'inv_1',
  invoiceNumber: 'INV-1',
  customerId: 'cust_1',
  customerName: 'Acme Co',
  amount: 30,
  paymentDate: '2026-06-05',
  method: 'cash',
  reference: null,
  notes: null,
};

let locked = false;
let restoreSource: () => void;

/** Real stores over in-memory repositories, with one record of each kind created while unlocked. */
async function seededStores() {
  const repos = {
    customers: new InMemoryCustomerRepository(),
    items: new InMemoryItemRepository(),
    invoices: new InMemoryInvoiceRepository(),
    payments: new InMemoryPaymentRepository(),
    business: new InMemoryBusinessRepository(),
  };
  const stores = {
    customers: createCustomerStore(repos.customers),
    items: createItemStore(repos.items),
    invoices: createInvoiceStore(repos.invoices, repos.business, new ZeroPaymentTotalsRepository()),
    payments: createPaymentStore(repos.payments),
    business: createBusinessProfileStore(repos.business, { importLogo: async (uri: string) => uri, isManaged: () => true }),
  };
  await stores.business.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme Ltd' });
  const customer = await stores.customers.getState().create({ ...EMPTY_CUSTOMER_INPUT, name: 'Client Co' });
  const item = await stores.items.getState().create({ ...EMPTY_ITEM_INPUT, name: 'Consulting' });
  const invoice = await stores.invoices.getState().create(invoiceInput);
  const payment = await stores.payments.getState().create({ ...paymentInput, invoiceId: invoice.id });
  return { repos, stores, records: { customer, item, invoice, payment } };
}

async function snapshot(repos: Awaited<ReturnType<typeof seededStores>>['repos']) {
  return JSON.stringify({
    customers: await repos.customers.list(),
    items: await repos.items.list(),
    invoices: await repos.invoices.list(),
    payments: await repos.payments.list(),
    business: await repos.business.getProfile(),
    // Invoice numbering: the next number must not move while read-only.
    settings: await repos.business.getInvoiceSettings(),
  });
}

describe('read-only business data after Sign Out (store-level enforcement)', () => {
  beforeEach(() => {
    locked = false;
    restoreSource = setBusinessReadOnlySource(() => locked);
  });
  afterEach(() => {
    restoreSource();
  });

  it('defaults to writable when no account source is registered (normal guest/Free experience)', () => {
    restoreSource();
    expect(isBusinessDataReadOnly()).toBe(false);
    restoreSource = setBusinessReadOnlySource(() => locked);
  });

  it('refuses every create, edit, cancel and delete — and nothing in any repository changes', async () => {
    const { repos, stores, records } = await seededStores();
    const before = await snapshot(repos);
    locked = true;

    const attempts: [string, () => Promise<unknown>][] = [
      ['create invoice', () => stores.invoices.getState().create(invoiceInput)],
      ['edit invoice', () => stores.invoices.getState().update(records.invoice.id, { ...invoiceInput, notes: 'x' } as never)],
      ['cancel invoice', () => stores.invoices.getState().cancel(records.invoice.id)],
      ['delete invoice', () => stores.invoices.getState().remove(records.invoice.id)],
      ['create customer', () => stores.customers.getState().create({ ...EMPTY_CUSTOMER_INPUT, name: 'New' })],
      ['edit customer', () => stores.customers.getState().update(records.customer.id, { ...EMPTY_CUSTOMER_INPUT, name: 'Renamed' })],
      ['delete customer', () => stores.customers.getState().remove(records.customer.id)],
      ['create item', () => stores.items.getState().create({ ...EMPTY_ITEM_INPUT, name: 'New' })],
      ['edit item', () => stores.items.getState().update(records.item.id, { ...EMPTY_ITEM_INPUT, name: 'Renamed' })],
      ['delete item', () => stores.items.getState().remove(records.item.id)],
      ['record payment', () => stores.payments.getState().create(paymentInput)],
      ['edit payment', () => stores.payments.getState().update(records.payment.id, { ...paymentInput, amount: 1 } as never)],
      ['delete payment', () => stores.payments.getState().remove(records.payment.id)],
      ['edit business profile', () => stores.business.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Changed' })],
    ];
    for (const [label, attempt] of attempts) {
      await expect(attempt()).rejects.toBeInstanceOf(ReadOnlyModeError);
      expect([label, await snapshot(repos)]).toEqual([label, before]);
    }
  });

  it('viewing still works while read-only', async () => {
    const { stores, records } = await seededStores();
    locked = true;

    await stores.invoices.getState().load();
    await stores.customers.getState().load();
    await stores.items.getState().load();

    expect(stores.invoices.getState().entries).toHaveLength(1);
    expect(stores.customers.getState().customers).toHaveLength(1);
    expect(stores.items.getState().items).toHaveLength(1);
    expect(await stores.invoices.getState().getDetail(records.invoice.id)).not.toBeNull();
  });

  it('signing in again (unlocked) restores normal editing on the same, unchanged data', async () => {
    const { stores, records } = await seededStores();
    locked = true;
    await expect(stores.customers.getState().remove(records.customer.id)).rejects.toBeInstanceOf(ReadOnlyModeError);
    locked = false;

    const renamed = await stores.customers.getState().update(records.customer.id, { ...EMPTY_CUSTOMER_INPUT, name: 'Renamed' });

    expect(renamed.name).toBe('Renamed');
    const second = await stores.invoices.getState().create(invoiceInput);
    expect(second.invoiceNumber).not.toBe(records.invoice.invoiceNumber);
  });
});

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
import { describeSaveError } from '@/domain/invoice/saveDiagnostics';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { InvoiceLimitError } from '@/domain/subscription/invoiceAccess';

import { createInvoiceStore } from '../invoiceStore';

/** QA BUG-01 / BUG-13: save failures are logged (without customer data) and a retry can never duplicate an invoice. */

const CUSTOMER = 'Jane Private Customer';

function makeInput(): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: CUSTOMER,
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: null,
    notes: 'Secret gate code 1234',
    terms: null,
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 50 }],
  };
}

async function businessWithProfile() {
  const business = new InMemoryBusinessRepository();
  await business.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', invoicePrefix: 'INV-' });
  return business;
}

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

function loggedText(): string {
  return warn.mock.calls.map((call) => call.join(' ')).join('\n');
}

describe('invoiceStore save failures', () => {
  it('a failed insert is rethrown and logged with its stage, never with customer details', async () => {
    const invoices = new InMemoryInvoiceRepository();
    jest
      .spyOn(invoices, 'create')
      .mockRejectedValueOnce(new Error(`Failed query: insert into "invoice" values (?, ?)\nparams: inv_1,${CUSTOMER}`));
    const store = createInvoiceStore(invoices, await businessWithProfile(), new ZeroPaymentTotalsRepository());

    await expect(store.getState().create(makeInput())).rejects.toThrow('Failed query');

    expect(loggedText()).toContain('[InvoiceSave] failed at insert');
    expect(loggedText()).not.toContain(CUSTOMER);
    expect(loggedText()).not.toContain('Secret gate code');
    expect(await invoices.list()).toHaveLength(0);
  });

  it('a failed insert gives its number back, so the retry is saved as INV-01 with no gap (M-01)', async () => {
    const invoices = new InMemoryInvoiceRepository();
    jest.spyOn(invoices, 'create').mockRejectedValueOnce(new Error('disk I/O error'));
    const business = await businessWithProfile();
    const store = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository());

    await expect(store.getState().create(makeInput())).rejects.toThrow('disk I/O error');
    const retried = await store.getState().create(makeInput());

    expect(retried.invoiceNumber).toBe('INV-01');
    expect((await business.getProfile())?.nextInvoiceNumber).toBe(2);
  });

  it('a failure after reserving but before the insert also gives the number back (M-01)', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const business = await businessWithProfile();
    jest.spyOn(business, 'getInvoiceTypeSelection').mockRejectedValueOnce(new Error('read failed'));
    const store = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository());

    await expect(store.getState().create(makeInput())).rejects.toThrow('read failed');
    expect((await store.getState().create(makeInput())).invoiceNumber).toBe('INV-01');
  });

  it('logs the entitlement step when the subscription check throws unexpectedly', async () => {
    const store = createInvoiceStore(new InMemoryInvoiceRepository(), await businessWithProfile(), new ZeroPaymentTotalsRepository(), {
      assertCanCreate: () => Promise.reject(new TypeError('secure store unavailable')),
      recordCreated: () => Promise.resolve(),
    });

    await expect(store.getState().create(makeInput())).rejects.toThrow('secure store unavailable');
    expect(loggedText()).toContain('failed at entitlement: TypeError: secure store unavailable');
  });

  it('does not log expected refusals such as the monthly limit', async () => {
    const store = createInvoiceStore(new InMemoryInvoiceRepository(), await businessWithProfile(), new ZeroPaymentTotalsRepository(), {
      assertCanCreate: () => Promise.reject(new InvoiceLimitError({ used: 8, limit: 8 } as never)),
      recordCreated: () => Promise.resolve(),
    });

    await expect(store.getState().create(makeInput())).rejects.toBeInstanceOf(InvoiceLimitError);
    expect(warn).not.toHaveBeenCalled();
  });

  it('when the insert committed but reading it back failed, reports success instead of inviting a duplicate retry', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const realCreate = invoices.create.bind(invoices);
    jest.spyOn(invoices, 'create').mockImplementationOnce(async (number, input) => {
      await realCreate(number, input);
      throw new Error('read-back failed');
    });
    const store = createInvoiceStore(invoices, await businessWithProfile(), new ZeroPaymentTotalsRepository());

    const saved = await store.getState().create(makeInput());

    const all = await invoices.list();
    expect(all).toHaveLength(1);
    expect(saved.id).toBe(all[0].id);
    expect(saved.invoiceNumber).toBe(all[0].invoiceNumber);
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0].lineTotal).toBe(100);
  });

  it('two overlapping creates (double tap) save two distinct numbers, never the same one twice', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const store = createInvoiceStore(invoices, await businessWithProfile(), new ZeroPaymentTotalsRepository());

    const [a, b] = await Promise.all([store.getState().create(makeInput()), store.getState().create(makeInput())]);

    expect(a.invoiceNumber).not.toBe(b.invoiceNumber);
    expect(await invoices.list()).toHaveLength(2);
  });
});

describe('describeSaveError', () => {
  it('strips Drizzle query params (row values) from the message and its cause', () => {
    const cause = new Error(`UNIQUE constraint failed\nparams: ${CUSTOMER}`);
    const error = Object.assign(new Error(`Failed query: insert into "invoice" (?)\nparams: ${CUSTOMER}, 99.50`), { cause });
    const text = describeSaveError(error);
    expect(text).toBe('Error: Failed query: insert into "invoice" (?) | cause Error: UNIQUE constraint failed');
    expect(text).not.toContain(CUSTOMER);
  });

  it('describes non-Error values by type only', () => {
    expect(describeSaveError({ customerName: CUSTOMER })).toBe('non-Error value (object)');
  });
});

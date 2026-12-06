import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { INVOICE_TOTAL_LIMIT_MESSAGE, NumericLimitError } from '@/domain/shared/numericLimits';

import { createInvoiceStore } from '../invoiceStore';

function makeInput(prices: number[]): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: null,
    notes: null,
    terms: null,
    items: prices.map((unitPrice, i) => ({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: `Line ${i + 1}`, quantity: 1, unitPrice })),
  };
}

async function setup() {
  const business = new InMemoryBusinessRepository();
  await business.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT });
  // Move the counter the only way it can move (M-02): by reserving numbers.
  for (let i = 1; i < 7; i += 1) await business.reserveNextInvoiceNumber();
  const invoices = new InMemoryInvoiceRepository();
  const store = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository());
  return { business, invoices, store };
}

describe('invoice total limit (BUG-06)', () => {
  it('rejects a create whose valid lines sum past the limit, without saving or using an invoice number', async () => {
    const { business, invoices, store } = await setup();

    const attempt = store.getState().create(makeInput([6_000_000_000, 6_000_000_000]));
    await expect(attempt).rejects.toBeInstanceOf(NumericLimitError);
    await expect(store.getState().create(makeInput([6_000_000_000, 6_000_000_000]))).rejects.toThrow(INVOICE_TOTAL_LIMIT_MESSAGE);

    expect(await invoices.list()).toHaveLength(0);
    expect((await business.getProfile())?.nextInvoiceNumber).toBe(7);
  });

  it('allows a total of exactly 9,999,999,999.99', async () => {
    const { store } = await setup();
    const created = await store.getState().create(makeInput([4_999_999_999.99, 5_000_000_000]));
    const detail = await store.getState().getDetail(created.id);
    expect(detail?.totals.grandTotal).toBe(9_999_999_999.99);
  });

  it('rejects an update over the limit and leaves the saved invoice unchanged', async () => {
    const { store } = await setup();
    const created = await store.getState().create(makeInput([100]));

    await expect(
      store.getState().update(created.id, { ...makeInput([9_999_999_999.99, 1]), issueDate: created.issueDate }),
    ).rejects.toBeInstanceOf(NumericLimitError);

    const detail = await store.getState().getDetail(created.id);
    expect(detail?.totals.grandTotal).toBe(100);
  });

  it('existing records above the limit still load unchanged', async () => {
    const { invoices, store } = await setup();
    // Written directly, as data saved before limits existed would be.
    const legacy = await invoices.create('INV-OLD', makeInput([20_000_000_000]));
    const detail = await store.getState().getDetail(legacy.id);
    expect(detail?.totals.grandTotal).toBe(20_000_000_000);
  });
});

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { createInvoiceStore } from '@/state/invoiceStore';
import { createPaymentStore } from '@/state/paymentStore';

let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;
let mockPaymentStore: ReturnType<typeof createPaymentStore>;

jest.mock('@/state/invoiceStore', () => {
  const actual = jest.requireActual('@/state/invoiceStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceStore: (...args: unknown[]) => (mockInvoiceStore as any)(...args),
  };
});

jest.mock('@/state/paymentStore', () => {
  const actual = jest.requireActual('@/state/paymentStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    usePaymentStore: (...args: unknown[]) => (mockPaymentStore as any)(...args),
  };
});

import { EditPaymentScreen } from '../EditPaymentScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn(), popToTop: jest.fn() };

function makeInput(overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: '2099-01-01',
    notes: null,
    terms: null,
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 1, unitPrice: 100 }],
    ...overrides,
  };
}

const MESSAGE = "Amount can't exceed the remaining balance (50.00).";

/** One rendered flow per file — see the note in `RecordPaymentScreen.save.test.tsx`. */
describe('EditPaymentScreen overpayment (BUG-03)', () => {
  it('caps an edit at the total minus the other payments, keeping the typed amount and the stored payment intact', async () => {
    const invoices = new InMemoryInvoiceRepository();
    const created = await invoices.create('INV-1', makeInput()); // grand total 100
    const payments = new InMemoryPaymentRepository();
    const base = {
      invoiceId: created.id,
      invoiceNumber: 'INV-1',
      customerId: 'cust_1',
      customerName: 'Acme Co',
      paymentDate: '2026-06-05',
      method: 'cash' as const,
      reference: null,
      notes: null,
    };
    const edited = await payments.create({ ...base, amount: 30 });
    await payments.create({ ...base, amount: 50 });
    mockInvoiceStore = createInvoiceStore(invoices, new InMemoryBusinessRepository(), new ZeroPaymentTotalsRepository());
    mockPaymentStore = createPaymentStore(payments);

    const view = await render(
      <EditPaymentScreen navigation={navigation as never} route={{ params: { paymentId: edited.id } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-amount')).toBeTruthy());

    // Available for this payment: 100 total - 50 other payment = 50.
    await fireEvent.changeText(view.getByTestId('field-amount'), '50.01');
    expect(view.getByTestId('field-amount').props.value).toBe('50.01');
    expect(view.getByTestId('field-amount-error').props.children).toBe(MESSAGE);

    await fireEvent.press(view.getByTestId('save-payment'));
    await waitFor(() => expect(view.getByTestId('field-amount-error').props.children).toBe(MESSAGE));
    expect((await payments.getById(edited.id))?.amount).toBe(30);
    expect(navigation.popToTop).not.toHaveBeenCalled();

    await fireEvent.changeText(view.getByTestId('field-amount'), '50');
    await waitFor(() => expect(view.queryByTestId('field-amount-error')).toBeNull());
    await fireEvent.press(view.getByTestId('save-payment'));

    await waitFor(() => expect(navigation.popToTop).toHaveBeenCalled());
    expect((await payments.getById(edited.id))?.amount).toBe(50);
    expect(await payments.listByInvoice(created.id)).toHaveLength(2);
  });
});

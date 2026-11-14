import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { createInvoiceStore } from '@/state/invoiceStore';
import { PaymentExceedsBalanceError } from '@/domain/payment/errors';
import type { PaymentInput } from '@/domain/payment/types';
import { createPaymentStore } from '@/state/paymentStore';
import { toast } from '@/state/toastStore';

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

import { RecordPaymentScreen } from '../RecordPaymentScreen';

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

/** Stands in for the SQLite guard: the invoice was paid elsewhere after this screen loaded. */
class PaidElsewhereRepository extends InMemoryPaymentRepository {
  async create(_input: PaymentInput): Promise<never> {
    throw new PaymentExceedsBalanceError(0);
  }
}

/** One submitting flow per file. */
describe('RecordPaymentScreen with a stale balance (BUG-16)', () => {
  it('explains that the invoice is now fully paid, records nothing and stays put', async () => {
    const toastSpy = jest.spyOn(toast, 'error');
    const invoices = new InMemoryInvoiceRepository();
    const created = await invoices.create('INV-1', makeInput()); // grand total 100
    const payments = new PaidElsewhereRepository();
    mockInvoiceStore = createInvoiceStore(invoices, new InMemoryBusinessRepository(), new ZeroPaymentTotalsRepository());
    mockPaymentStore = createPaymentStore(payments);

    const view = await render(
      <RecordPaymentScreen navigation={navigation as never} route={{ params: { invoiceId: created.id } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-amount')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-paymentDate'), '2026-06-05');
    await fireEvent.press(view.getByTestId('full-pay-button'));
    await fireEvent.press(view.getByTestId('save-payment'));

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith({ title: 'Payment not recorded', message: 'This invoice is already fully paid.' }),
    );
    expect(await payments.listByInvoice(created.id)).toHaveLength(0);
    expect(navigation.navigate).not.toHaveBeenCalled();
    toastSpy.mockRestore();
  });
});

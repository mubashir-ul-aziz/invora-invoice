import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { PaymentBackedPaymentTotalsRepository } from '@/data/paymentTotals/PaymentBackedPaymentTotalsRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { createCustomerStore } from '@/state/customerStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { createPaymentStore } from '@/state/paymentStore';

let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;
let mockCustomerStore: ReturnType<typeof createCustomerStore>;
let mockPaymentStore: ReturnType<typeof createPaymentStore>;

jest.mock('@/state/invoiceStore', () => {
  const actual = jest.requireActual('@/state/invoiceStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceStore: (...args: unknown[]) => (mockInvoiceStore as any)(...args),
  };
});

jest.mock('@/state/customerStore', () => {
  const actual = jest.requireActual('@/state/customerStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useCustomerStore: (...args: unknown[]) => (mockCustomerStore as any)(...args),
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

import { InvoiceDetailScreen } from '../InvoiceDetailScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function makeInput(overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: '2099-01-01',
    notes: null,
    terms: null,
    // 10 x 100 = grand total 1000, matching the brief's worked example.
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 10, unitPrice: 100 }],
    ...overrides,
  };
}

function renderScreen(invoiceId: string) {
  return render(
    <InvoiceDetailScreen navigation={navigation as never} route={{ params: { invoiceId } } as never} />,
  );
}

/** One render per file. */
describe('InvoiceDetailScreen dates (BUG-19)', () => {
  it('shows the issue date with a month name, not as ambiguous numbers', async () => {
    mockCustomerStore = createCustomerStore(new InMemoryCustomerRepository());
    const invoices = new InMemoryInvoiceRepository();
    const created = await invoices.create('INV-1', makeInput({ issueDate: '2026-11-13' }));
    const paymentRepo = new InMemoryPaymentRepository();
    mockInvoiceStore = createInvoiceStore(
      invoices,
      new InMemoryBusinessRepository(),
      new PaymentBackedPaymentTotalsRepository(paymentRepo),
    );
    mockPaymentStore = createPaymentStore(paymentRepo);

    const view = await renderScreen(created.id);

    await waitFor(() => expect(view.getByText(formatDisplayDate('2026-11-13'))).toBeTruthy());
    expect(view.queryByText(/\b11\/13\/2026\b|\b13\/11\/2026\b/)).toBeNull();
    // The due date is shown as a date too, not as a count of days.
    expect(view.getByText('Due Date')).toBeTruthy();
    expect(view.getByTestId('invoice-detail-due-date')).toHaveTextContent(formatDisplayDate('2099-01-01'));
    // The stored date itself is untouched.
    expect((await invoices.getById(created.id))?.issueDate).toBe('2026-11-13');
  });
});

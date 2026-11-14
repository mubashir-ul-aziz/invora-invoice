import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { PaymentBackedPaymentTotalsRepository } from '@/data/paymentTotals/PaymentBackedPaymentTotalsRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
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

async function setUpWithPayments(amounts: number[]) {
  mockCustomerStore = createCustomerStore(new InMemoryCustomerRepository());
  const invoices = new InMemoryInvoiceRepository();
  const created = await invoices.create('INV-1', makeInput()); // grand total 1,000
  const paymentRepo = new InMemoryPaymentRepository();
  const recorded = [];
  for (const amount of amounts) {
    recorded.push(
      await paymentRepo.create({
        invoiceId: created.id,
        invoiceNumber: 'INV-1',
        customerId: 'cust_1',
        customerName: 'Acme Co',
        amount,
        paymentDate: '2026-06-05',
        method: 'cash',
        reference: null,
        notes: null,
      }),
    );
  }
  mockInvoiceStore = createInvoiceStore(
    invoices,
    new InMemoryBusinessRepository(),
    new PaymentBackedPaymentTotalsRepository(paymentRepo),
  );
  mockPaymentStore = createPaymentStore(paymentRepo);
  return { invoiceId: created.id, paymentRepo, recorded };
}

describe('InvoiceDetailScreen Record Payment availability (BUG-16)', () => {
  it('disables Record Payment once payments (with cent rounding) cover the total', async () => {
    const { invoiceId } = await setUpWithPayments([333.33, 333.33, 333.34]);
    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('action-record-payment')).toBeTruthy());
    await waitFor(() => expect(view.getByTestId('action-record-payment').props.accessibilityState).toMatchObject({ disabled: true }));
  });

  it('keeps Record Payment available on a partially paid invoice, including after a payment is deleted', async () => {
    const { invoiceId, paymentRepo, recorded } = await setUpWithPayments([600, 400]);
    await paymentRepo.delete(recorded[1].id);
    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('invoice-detail-payment-summary')).toBeTruthy());
    expect(view.getByTestId('action-record-payment').props.accessibilityState?.disabled ?? false).toBe(false);
  });
});

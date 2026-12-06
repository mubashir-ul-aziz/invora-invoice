import { Alert } from 'react-native';
import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
import { createCustomerStore } from '@/state/customerStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { createPaymentStore } from '@/state/paymentStore';
import { toast } from '@/state/toastStore';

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
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', unitPrice: 50 }],
    ...overrides,
  };
}

describe('InvoiceDetailScreen delete with payments (M-10)', () => {
  it('refuses to delete an invoice with a recorded payment and offers Cancel instead', async () => {
    const alerts: { title: string; message?: string; buttons: string[] }[] = [];
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation((title, message, buttons) => {
      alerts.push({ title, message, buttons: (buttons ?? []).map((b) => b.text ?? '') });
    });
    mockCustomerStore = createCustomerStore(new InMemoryCustomerRepository());
    const invoices = new InMemoryInvoiceRepository();
    const created = await invoices.create('INV-1', makeInput());
    const payments = new InMemoryPaymentRepository();
    await payments.create({
      invoiceId: created.id,
      invoiceNumber: 'INV-1',
      customerId: 'cust_1',
      customerName: 'Acme Co',
      amount: 20,
      paymentDate: '2026-06-05',
      method: 'cash',
      reference: null,
      notes: null,
    });
    mockPaymentStore = createPaymentStore(payments);
    mockInvoiceStore = createInvoiceStore(invoices, new InMemoryBusinessRepository(), new ZeroPaymentTotalsRepository());

    const view = await render(
      <InvoiceDetailScreen navigation={navigation as never} route={{ params: { invoiceId: created.id } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('invoice-detail-menu')).toBeTruthy());
    await waitFor(() => expect(view.queryByTestId('invoice-detail-no-payments')).toBeNull());
    fireEvent.press(view.getByTestId('invoice-detail-menu'));
    await waitFor(() => expect(view.getByTestId('action-delete-invoice')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-delete-invoice'));

    await waitFor(() => expect(alerts).toHaveLength(1));
    expect(alerts[0].title).toBe("Can't delete invoice");
    expect(alerts[0].message).toContain('1 recorded payment');
    expect(alerts[0].buttons).toEqual(['Keep invoice', 'Cancel invoice']);
    expect(await invoices.getById(created.id)).not.toBeNull();
    expect(await payments.list()).toHaveLength(1);
    expect(navigation.goBack).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });
});

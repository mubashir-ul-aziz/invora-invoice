import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { PaymentBackedPaymentTotalsRepository } from '@/data/paymentTotals/PaymentBackedPaymentTotalsRepository';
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

async function setUp() {
  mockCustomerStore = createCustomerStore(new InMemoryCustomerRepository());
  const invoices = new InMemoryInvoiceRepository();
  const created = await invoices.create('INV-1', makeInput()); // grand total 1,000
  const paymentRepo = new InMemoryPaymentRepository();
  await paymentRepo.create({
    invoiceId: created.id,
    invoiceNumber: 'INV-1',
    customerId: 'cust_1',
    customerName: 'Acme Co',
    amount: 250,
    paymentDate: '2026-06-05',
    method: 'cash',
    reference: null,
    notes: null,
  });
  mockInvoiceStore = createInvoiceStore(invoices, new InMemoryBusinessRepository(), new PaymentBackedPaymentTotalsRepository(paymentRepo));
  mockPaymentStore = createPaymentStore(paymentRepo);
  return { invoiceId: created.id, invoices, paymentRepo };
}

/** Cancel/Void from Invoice Detail. One render per test. */
describe('InvoiceDetailScreen cancel invoice', () => {
  afterEach(() => jest.restoreAllMocks());

  it('confirms first, explains recorded payments are kept and not refunded, then shows the cancelled state', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === 'destructive')?.onPress?.();
    });
    const success = jest.spyOn(toast, 'success');
    const { invoiceId, invoices, paymentRepo } = await setUp();
    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('invoice-detail-menu')).toBeTruthy());
    await fireEvent.press(view.getByTestId('invoice-detail-menu'));
    await fireEvent.press(view.getByTestId('action-cancel-invoice'));

    const [title, message, buttons] = alert.mock.calls[0];
    expect(title).toBe('Cancel invoice');
    expect(message).toMatch(/stays in your records/);
    expect(message).toMatch(/\$250\.00 in payments is recorded/);
    expect(message).toMatch(/does not refund them/);
    expect(buttons?.map((b) => b.text)).toEqual(['Keep invoice', 'Cancel invoice']);

    await waitFor(() => expect(view.getByTestId('invoice-detail-cancelled-banner')).toBeTruthy());
    expect(view.getByTestId('invoice-detail-cancelled-payments').props.children).toMatch(/\$250\.00 .*not refunded automatically/);
    expect(view.queryByTestId('action-record-payment')).toBeNull();
    expect(view.queryByTestId('action-edit-invoice-quick')).toBeNull();
    expect(success).toHaveBeenCalledWith('Invoice INV-1 cancelled');

    // Kept, not deleted; payments untouched.
    const stored = await invoices.getById(invoiceId);
    expect(stored?.cancelledAt).toEqual(expect.any(String));
    expect(stored?.invoiceNumber).toBe('INV-1');
    expect(await paymentRepo.listByInvoice(invoiceId)).toHaveLength(1);

    await fireEvent.press(view.getByTestId('invoice-detail-menu'));
    expect(view.queryByTestId('action-cancel-invoice')).toBeNull();
    expect(view.queryByTestId('action-edit-invoice')).toBeNull();
    expect(view.getByTestId('action-duplicate-invoice')).toBeTruthy();
  });

  it('choosing "Keep invoice" changes nothing', async () => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === 'cancel')?.onPress?.();
    });
    const { invoiceId, invoices } = await setUp();
    const view = await renderScreen(invoiceId);

    await waitFor(() => expect(view.getByTestId('invoice-detail-menu')).toBeTruthy());
    await fireEvent.press(view.getByTestId('invoice-detail-menu'));
    await fireEvent.press(view.getByTestId('action-cancel-invoice'));

    expect((await invoices.getById(invoiceId))?.cancelledAt ?? null).toBeNull();
    expect(view.queryByTestId('invoice-detail-cancelled-banner')).toBeNull();
    expect(view.getByTestId('action-record-payment')).toBeTruthy();
  });
});

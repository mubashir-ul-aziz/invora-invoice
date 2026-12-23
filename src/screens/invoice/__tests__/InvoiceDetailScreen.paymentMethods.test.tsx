import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { withContextualMenu } from '@/lib/testing/contextualMenu';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { createCustomerStore } from '@/state/customerStore';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceInput } from '@/domain/invoice/types';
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

import { useBusinessProfileStore } from '@/state/businessProfileStore';
import type { InvoicePaymentMethodSnapshot } from '@/domain/paymentMethod/snapshot';

import { InvoiceDetailScreen } from '../InvoiceDetailScreen';

const navigation = withContextualMenu({ navigate: jest.fn(), goBack: jest.fn() });

beforeEach(() => navigation.setOptions.mockClear());

function makeInput(overrides: Partial<InvoiceInput> = {}): InvoiceInput {
  return {
    customerId: 'cust_1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-06-01',
    dueDate: '2099-01-01',
    notes: 'Thanks for your business',
    terms: 'Net 15',
    items: [{ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget', quantity: 2, unitPrice: 50 }],
    ...overrides,
  };
}

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, left: 0, right: 0, bottom: 34 } };

function renderScreen(invoiceId: string) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <InvoiceDetailScreen navigation={navigation as never} route={{ params: { invoiceId } } as never} />
    </SafeAreaProvider>,
  );
}

const MEEZAN: InvoicePaymentMethodSnapshot = {
  id: 'pm1',
  type: 'bank',
  providerName: 'Meezan Bank',
  accountHolder: 'Acme Tiles',
  accountId: '0123456789',
  extraDetails: 'IBAN: PK36MEZN0001230123456789',
  paymentLink: null,
  instructions: null,
};
const STRIPE: InvoicePaymentMethodSnapshot = {
  id: 'pm2',
  type: 'link',
  providerName: 'Stripe',
  accountHolder: null,
  accountId: null,
  extraDetails: null,
  paymentLink: 'https://buy.stripe.com/x',
  instructions: 'Pay within 7 days',
};

async function renderInvoice(input: Partial<InvoiceInput>, legacyBankAccountNumber: string | null = null) {
  useBusinessProfileStore.setState({ status: 'ready', profile: { bankAccountNumber: legacyBankAccountNumber } as never });
  const invoices = new InMemoryInvoiceRepository();
  const created = await invoices.create('INV-1', makeInput(input));
  if (input.paymentMethods === null) {
    // Saved before payment methods existed: SQLite returns null for its empty column (new invoices store []).
    const read = invoices.getById.bind(invoices);
    invoices.getById = async (id) => {
      const invoice = await read(id);
      return invoice && { ...invoice, paymentMethods: null };
    };
  }
  mockInvoiceStore = createInvoiceStore(invoices, new InMemoryBusinessRepository(), new ZeroPaymentTotalsRepository());
  const view = await renderScreen(created.id);
  await waitFor(() => expect(view.getByTestId('invoice-detail-status')).toBeTruthy());
  return view;
}

describe('InvoiceDetailScreen payment methods (read-only)', () => {
  beforeEach(() => {
    mockCustomerStore = createCustomerStore(new InMemoryCustomerRepository());
    mockPaymentStore = createPaymentStore(new InMemoryPaymentRepository());
  });

  it('lists only each method\'s provider and account holder', async () => {
    const view = await renderInvoice({ paymentMethods: [MEEZAN, STRIPE] }, 'OLD-NUMBER');

    expect(view.getByTestId('invoice-detail-payment-methods')).toHaveTextContent(/Read-only view/);
    expect(view.getByTestId('invoice-detail-payment-methods-0')).toHaveTextContent(/^Meezan BankAcme Tiles/);
    expect(view.getByTestId('invoice-detail-payment-methods-1')).toHaveTextContent(/^Stripe/);
    // The holder name stays on one line, ending in "…" when it is longer.
    expect(view.getByText('Acme Tiles').props).toMatchObject({ numberOfLines: 1, ellipsizeMode: 'tail' });
    // The details (and the old bank number, which frozen methods replace) stay out of the list.
    expect(view.queryByText(/0123456789|IBAN|buy\.stripe|Pay within|OLD-NUMBER/)).toBeNull();
    expect(view.queryByTestId('invoice-detail-payment-methods-sheet')).toBeNull();
  });

  it('opens every detail of a tapped method in a read-only bottom sheet', async () => {
    const view = await renderInvoice({ paymentMethods: [MEEZAN, STRIPE] });

    await fireEvent.press(view.getByTestId('invoice-detail-payment-methods-0'));

    const sheet = within(view.getByTestId('invoice-detail-payment-methods-sheet'));
    expect(sheet.getByTestId('invoice-detail-payment-methods-sheet-title')).toHaveTextContent('Meezan Bank');
    expect(sheet.getByTestId('invoice-detail-payment-methods-sheet-type')).toHaveTextContent('TypeBank');
    expect(sheet.getByTestId('invoice-detail-payment-methods-sheet-account-holder')).toHaveTextContent('Account HolderAcme Tiles');
    expect(sheet.getByTestId('invoice-detail-payment-methods-sheet-account-id')).toHaveTextContent('Account Number0123456789');
    expect(sheet.getByTestId('invoice-detail-payment-methods-sheet-extra-details')).toHaveTextContent(/IBAN: PK36MEZN/);
    expect(sheet.queryByTestId('invoice-detail-payment-methods-sheet-payment-link')).toBeNull();
    // Read-only: no Default switch, no Edit button, no "Show on Invoices" (a saved-method setting).
    expect(sheet.queryByTestId('invoice-detail-payment-methods-sheet-default')).toBeNull();
    expect(sheet.queryByTestId('invoice-detail-payment-methods-sheet-edit')).toBeNull();
    expect(sheet.queryByTestId('invoice-detail-payment-methods-sheet-show-on-invoice')).toBeNull();
    expect(view.queryAllByRole('switch')).toHaveLength(0);
    // Long details scroll inside the sheet, which is at most 77% of the screen.
    expect(sheet.getByTestId('invoice-detail-payment-methods-sheet-scroll')).toBeTruthy();
    expect(StyleSheet.flatten(view.getByTestId('invoice-detail-payment-methods-sheet').props.style).maxHeight).toBe(
      Math.round(Dimensions.get('window').height * 0.77),
    );

    await fireEvent.press(view.getByTestId('invoice-detail-payment-methods-sheet-backdrop'));
    expect(view.queryByTestId('invoice-detail-payment-methods-sheet')).toBeNull();

    await fireEvent.press(view.getByTestId('invoice-detail-payment-methods-1'));
    const linkSheet = within(view.getByTestId('invoice-detail-payment-methods-sheet'));
    expect(linkSheet.getByTestId('invoice-detail-payment-methods-sheet-type')).toHaveTextContent('TypePayment Link');
    expect(linkSheet.getByTestId('invoice-detail-payment-methods-sheet-payment-link')).toHaveTextContent(/buy\.stripe\.com/);
    expect(linkSheet.getByTestId('invoice-detail-payment-methods-sheet-instructions')).toHaveTextContent(/Pay within 7 days/);
  });

  it('shows no card when the invoice has no payment methods', async () => {
    const view = await renderInvoice({ paymentMethods: [] }, 'OLD-NUMBER');
    expect(view.queryByTestId('invoice-detail-payment-methods')).toBeNull();
  });

  it('shows the old bank account number for an invoice saved before payment methods existed, like its PDF', async () => {
    const view = await renderInvoice({ paymentMethods: null }, ' 0011-2233 ');
    expect(view.getByTestId('invoice-detail-payment-methods-0')).toHaveTextContent(/^Bank/);

    await fireEvent.press(view.getByTestId('invoice-detail-payment-methods-0'));
    expect(view.getByTestId('invoice-detail-payment-methods-sheet-account-id')).toHaveTextContent('Account Number0011-2233');
  });
});

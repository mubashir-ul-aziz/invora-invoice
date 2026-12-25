import { render, waitFor, fireEvent, within } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryDashboardRepository } from '@/data/dashboard/InMemoryDashboardRepository';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';
import type { Invoice } from '@/domain/invoice/types';
import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { createDashboardStore } from '@/state/dashboardStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { createInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { lightColors, MIN_TOUCH_TARGET } from '@/theme/colors';

let mockDashboardStore: ReturnType<typeof createDashboardStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;
let mockInvoiceSettingsStore: ReturnType<typeof createInvoiceSettingsStore>;
// The Dashboard screen now also preloads the business profile (for the
// Stitch-matched greeting header's business name/VAT line) — mocked here
// purely so it never touches the real SQLite repository in tests; nothing
// in this file asserts on business profile data.
let mockBusinessProfileStore: ReturnType<typeof createBusinessProfileStore>;

jest.mock('@/state/dashboardStore', () => {
  const actual = jest.requireActual('@/state/dashboardStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useDashboardStore: (...args: unknown[]) => (mockDashboardStore as any)(...args),
  };
});

jest.mock('@/state/businessProfileStore', () => {
  const actual = jest.requireActual('@/state/businessProfileStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useBusinessProfileStore: (...args: unknown[]) => (mockBusinessProfileStore as any)(...args),
  };
});

jest.mock('@/state/invoiceTypeStore', () => {
  const actual = jest.requireActual('@/state/invoiceTypeStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
  };
});

jest.mock('@/state/invoiceSettingsStore', () => {
  const actual = jest.requireActual('@/state/invoiceSettingsStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceSettingsStore: (...args: unknown[]) => (mockInvoiceSettingsStore as any)(...args),
  };
});

import { DashboardScreen } from '../DashboardScreen';

const navigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  popToTop: jest.fn(),
  dispatch: jest.fn(),
  addListener: jest.fn(() => jest.fn()),
};

function renderScreen() {
  return render(<DashboardScreen navigation={navigation as never} route={{} as never} />);
}

function makeInvoice(overrides: Partial<Invoice> & { id: string }): Invoice {
  return {
    invoiceNumber: `INV-${overrides.id}`,
    customerId: 'cust-1',
    customerName: 'Acme Co',
    invoiceTypeId: 'general',
    issueDate: '2026-01-01',
    dueDate: null,
    notes: null,
    terms: null,
    items: [
      {
        id: 'line-1',
        itemId: null,
        itemName: 'Widget',
        description: null,
        sku: null,
        quantity: 1,
        unit: null,
        weight: null,
        length: null,
        width: null,
        height: null,
        unitPrice: 1000,
        discountPercent: null,
        taxPercent: null,
        subtotal: 1000,
        discountAmount: 0,
        taxAmount: 0,
        lineTotal: 1000,
      },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('DashboardScreen', () => {
  beforeEach(() => {
    (navigation.navigate as jest.Mock).mockClear();
    (navigation.addListener as jest.Mock).mockClear();
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    mockInvoiceSettingsStore = createInvoiceSettingsStore(new InMemoryBusinessRepository());
    mockBusinessProfileStore = createBusinessProfileStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
  });

  it('shows the empty summary and an empty-state prompt with no invoices', async () => {
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('dashboard-summary')).toBeTruthy());
    expect(within(view.getByTestId('summary-total-sales')).getByText('0.00')).toBeTruthy();
    expect(within(view.getByTestId('summary-invoice-count')).getByText('0')).toBeTruthy();
    expect(view.getByTestId('dashboard-recent-empty')).toBeTruthy();
    const examples = view.getByTestId('dashboard-see-examples');
    expect(StyleSheet.flatten(examples.props.style)).toMatchObject({ borderWidth: 1, borderColor: lightColors.primary });
    await fireEvent.press(examples);
    expect(navigation.navigate).toHaveBeenCalledWith('ExampleInvoices');
  });

  it('shows an error state with a retry action', async () => {
    mockDashboardStore = createDashboardStore({
      getInvoiceEntries: () => Promise.reject(new Error('boom')),
    });
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('dashboard-error')).toBeTruthy());
  });

  it('shows the brief’s worked example: $1,000 invoice, $300 + $200 payments', async () => {
    const invoices = [makeInvoice({ id: '1' })];
    const payments = [
      {
        id: 'p1',
        invoiceId: '1',
        invoiceNumber: 'INV-1',
        customerId: 'cust-1',
        customerName: 'Acme Co',
        amount: 300,
        paymentDate: '2026-01-01',
        method: 'cash' as const,
        reference: null,
        notes: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'p2',
        invoiceId: '1',
        invoiceNumber: 'INV-1',
        customerId: 'cust-1',
        customerName: 'Acme Co',
        amount: 200,
        paymentDate: '2026-01-01',
        method: 'cash' as const,
        reference: null,
        notes: null,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository(invoices, payments));
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('dashboard-summary')).toBeTruthy());
    expect(within(view.getByTestId('summary-total-sales')).getByText('1,000.00')).toBeTruthy();
    expect(within(view.getByTestId('summary-total-paid')).getByText('500.00')).toBeTruthy();
    expect(within(view.getByTestId('summary-total-outstanding')).getByText('500.00')).toBeTruthy();
    expect(within(view.getByTestId('summary-invoice-count')).getByText('1')).toBeTruthy();
    expect(view.getByTestId('dashboard-recent-invoice-1')).toBeTruthy();
  });

  it('tapping a recent invoice navigates to Invoice Detail', async () => {
    const invoices = [makeInvoice({ id: '1' })];
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository(invoices, []));
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('dashboard-recent-invoice-1')).toBeTruthy());
    fireEvent.press(view.getByTestId('dashboard-recent-invoice-1'));

    expect(navigation.navigate).toHaveBeenCalledWith('InvoiceDetail', { invoiceId: '1' });
  });

  it('"Create invoice" seeds the draft and opens the customer picker', async () => {
    const business = new InMemoryBusinessRepository();
    await business.saveProfile(VALID_BUSINESS_PROFILE_INPUT);
    mockBusinessProfileStore = createBusinessProfileStore(business);
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-create-invoice')).toBeTruthy());
    await waitFor(() => expect(mockBusinessProfileStore.getState().status).toBe('ready'));
    fireEvent.press(view.getByTestId('action-create-invoice'));

    expect(useInvoiceDraftStore.getState().mode).toBe('create');
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerList', {
      onSelectCustomer: expect.any(Function),
    });
    expect(navigation.navigate).not.toHaveBeenCalledWith('EditBusiness', expect.anything());
  });

  it('"Create invoice" with no business saved opens the Business form first, then continues once it is saved', async () => {
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-create-invoice')).toBeTruthy());
    await waitFor(() => expect(mockBusinessProfileStore.getState().status).toBe('ready'));
    fireEvent.press(view.getByTestId('action-create-invoice'));

    expect(navigation.navigate).toHaveBeenCalledWith('EditBusiness', { onSaved: expect.any(Function) });
    // Nothing is started until the business is saved — backing out of the form leaves no invoice behind.
    expect(navigation.navigate).not.toHaveBeenCalledWith('CustomerList', expect.anything());
    expect(useInvoiceDraftStore.getState().mode).not.toBe('create');

    const { onSaved } = (navigation.navigate as jest.Mock).mock.calls.find(([route]) => route === 'EditBusiness')![1];
    onSaved();

    expect(useInvoiceDraftStore.getState().mode).toBe('create');
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerList', { onSelectCustomer: expect.any(Function) });
  });

  it('"Create invoice" treats a saved business with a blank name as missing', async () => {
    const business = new InMemoryBusinessRepository();
    await business.saveProfile({ ...VALID_BUSINESS_PROFILE_INPUT, businessName: '   ' });
    mockBusinessProfileStore = createBusinessProfileStore(business);
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-create-invoice')).toBeTruthy());
    await waitFor(() => expect(mockBusinessProfileStore.getState().status).toBe('ready'));
    fireEvent.press(view.getByTestId('action-create-invoice'));

    expect(navigation.navigate).toHaveBeenCalledWith('EditBusiness', { onSaved: expect.any(Function) });
    expect(navigation.navigate).not.toHaveBeenCalledWith('CustomerList', expect.anything());
  });

  it('"Add customer" navigates to Create Customer', async () => {
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-add-customer')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-add-customer'));

    expect(navigation.navigate).toHaveBeenCalledWith('CreateCustomer');
  });

  it('"Record payment" opens the invoice picker, unscoped to any one customer', async () => {
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-record-payment')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-record-payment'));

    expect(navigation.navigate).toHaveBeenCalledWith('InvoiceList', {
      onSelectInvoice: expect.any(Function),
    });
  });

  it('"See all" switches to the Invoices tab instead of pushing another list', async () => {
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-see-all-invoices')).toBeTruthy());
    // Touch target: QA measured "See all" at 51×18.
    const seeAll = StyleSheet.flatten(view.getByTestId('action-see-all-invoices').props.style);
    expect(seeAll.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    fireEvent.press(view.getByTestId('action-see-all-invoices'));

    expect(navigation.dispatch).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'NAVIGATE',
        payload: expect.objectContaining({ name: 'InvoicesTab', params: { screen: 'InvoiceList', pop: true } }),
      }),
    );
    expect(navigation.navigate).not.toHaveBeenCalledWith('InvoiceList');
  });
});

import { fireEvent, waitFor } from '@testing-library/react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { VALID_BUSINESS_PROFILE } from '@/domain/business/testFixtures';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { createCustomerBalancesStore } from '@/state/customerBalancesStore';
import { createCustomerStore } from '@/state/customerStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { createInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { createInvoiceStore } from '@/state/invoiceStore';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockInvoiceStore: ReturnType<typeof createInvoiceStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;
let mockInvoiceSettingsStore: ReturnType<typeof createInvoiceSettingsStore>;
let mockCustomerStore: ReturnType<typeof createCustomerStore>;
let mockBalancesStore: ReturnType<typeof createCustomerBalancesStore>;

jest.mock('@/state/invoiceStore', () => ({
  ...jest.requireActual('@/state/invoiceStore'),
  useInvoiceStore: (...args: unknown[]) => (mockInvoiceStore as any)(...args),
}));
jest.mock('@/state/invoiceTypeStore', () => ({
  ...jest.requireActual('@/state/invoiceTypeStore'),
  useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
}));
jest.mock('@/state/invoiceSettingsStore', () => ({
  ...jest.requireActual('@/state/invoiceSettingsStore'),
  useInvoiceSettingsStore: (...args: unknown[]) => (mockInvoiceSettingsStore as any)(...args),
}));
jest.mock('@/state/customerStore', () => ({
  ...jest.requireActual('@/state/customerStore'),
  useCustomerStore: (...args: unknown[]) => (mockCustomerStore as any)(...args),
}));
jest.mock('@/state/customerBalancesStore', () => ({
  ...jest.requireActual('@/state/customerBalancesStore'),
  useCustomerBalancesStore: (...args: unknown[]) => (mockBalancesStore as any)(...args),
}));

import { InvoiceListScreen } from '@/screens/invoice/InvoiceListScreen';
import { CreateCustomerScreen } from '../CreateCustomerScreen';
import { CustomerListScreen } from '../CustomerListScreen';
import { renderFlow, stackRouteNames } from '@/navigation/realStackTestHarness';

/** One rendered flow per file. */
// Creating an invoice requires a saved business (see `useRequireBusinessProfile`).
beforeEach(() => {
  useBusinessProfileStore.setState({ status: 'ready', profile: VALID_BUSINESS_PROFILE });
});

describe('Quick-add customer from Invoice List → New Invoice (BUG-02)', () => {
  it('Cancel returns to the picker without creating anything; Save continues to Items with the new customer', async () => {
    const business = new InMemoryBusinessRepository();
    const customers = new InMemoryCustomerRepository();
    mockInvoiceStore = createInvoiceStore(new InMemoryInvoiceRepository(), business, new ZeroPaymentTotalsRepository());
    mockInvoiceTypeStore = createInvoiceTypeStore(business);
    mockInvoiceSettingsStore = createInvoiceSettingsStore(business);
    mockCustomerStore = createCustomerStore(customers);
    mockBalancesStore = createCustomerBalancesStore(new InMemoryCustomerActivityRepository());
    useInvoiceDraftStore.getState().reset();

    const view = await renderFlow('InvoiceList', {
      InvoiceList: InvoiceListScreen as never,
      CustomerList: CustomerListScreen as never,
      CreateCustomer: CreateCustomerScreen as never,
    });

    await waitFor(() => expect(view.getAllByTestId('action-create-invoice').length).toBeGreaterThan(0));
    await fireEvent.press(view.getAllByTestId('action-create-invoice')[0]);
    await waitFor(() => expect(stackRouteNames()).toEqual(['InvoiceList', 'CustomerList']));

    // Cancel: back to the picker, nothing created, draft untouched.
    await waitFor(() => expect(view.getAllByTestId('action-create-customer').length).toBeGreaterThan(0));
    await fireEvent.press(view.getAllByTestId('action-create-customer')[0]);
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-name'), 'Never Saved');
    await fireEvent.press(view.getByTestId('action-cancel-bottom'));
    await waitFor(() => expect(stackRouteNames()).toEqual(['InvoiceList', 'CustomerList']));
    expect(await customers.list()).toHaveLength(0);
    expect(useInvoiceDraftStore.getState().customer).toBeNull();

    // Save: continues to Items with exactly one new customer selected.
    await waitFor(() => expect(view.getAllByTestId('action-create-customer').length).toBeGreaterThan(0));
    await fireEvent.press(view.getAllByTestId('action-create-customer')[0]);
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-name'), 'From Invoices Co');
    await fireEvent.press(view.getByTestId('save-customer'));

    await waitFor(() => expect(view.getByTestId('stub-screen-name').props.children).toBe('CreateInvoiceItems'));
    expect(stackRouteNames()).toEqual(['InvoiceList', 'CreateInvoiceItems']);
    expect(view.getByTestId('stub-draft-customer').props.children).toBe('From Invoices Co');
    const saved = await customers.list();
    expect(saved.map((customer) => customer.name)).toEqual(['From Invoices Co']);
    expect(useInvoiceDraftStore.getState().customer?.id).toBe(saved[0].id);
    expect(useInvoiceDraftStore.getState().mode).toBe('create');
  });
});

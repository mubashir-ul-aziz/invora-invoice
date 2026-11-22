import { fireEvent, waitFor } from '@testing-library/react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryDashboardRepository } from '@/data/dashboard/InMemoryDashboardRepository';
import { VALID_BUSINESS_PROFILE_INPUT } from '@/domain/business/testFixtures';
import { EMPTY_INVOICE_SETTINGS_INPUT } from '@/domain/business/types';
import { createBusinessProfileStore } from '@/state/businessProfileStore';
import { createCustomerBalancesStore } from '@/state/customerBalancesStore';
import { createCustomerStore } from '@/state/customerStore';
import { createDashboardStore } from '@/state/dashboardStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { createInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockDashboardStore: ReturnType<typeof createDashboardStore>;
let mockBusinessProfileStore: ReturnType<typeof createBusinessProfileStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;
let mockInvoiceSettingsStore: ReturnType<typeof createInvoiceSettingsStore>;
let mockCustomerStore: ReturnType<typeof createCustomerStore>;
let mockBalancesStore: ReturnType<typeof createCustomerBalancesStore>;

jest.mock('@/state/dashboardStore', () => ({
  ...jest.requireActual('@/state/dashboardStore'),
  useDashboardStore: (...args: unknown[]) => (mockDashboardStore as any)(...args),
}));
jest.mock('@/state/businessProfileStore', () => ({
  ...jest.requireActual('@/state/businessProfileStore'),
  useBusinessProfileStore: (...args: unknown[]) => (mockBusinessProfileStore as any)(...args),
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

import { DashboardScreen } from '@/screens/dashboard/DashboardScreen';
import { CreateCustomerScreen } from '../CreateCustomerScreen';
import { CustomerListScreen } from '../CustomerListScreen';
import { renderFlow, stackRouteNames } from '@/navigation/realStackTestHarness';

/** One rendered flow per file. */
describe('Quick-add customer from Dashboard → New Invoice (BUG-02)', () => {
  it('saves the customer once, selects it, keeps the draft and continues straight to the Items step', async () => {
    const business = new InMemoryBusinessRepository();
    await business.saveInvoiceSettings({ ...EMPTY_INVOICE_SETTINGS_INPUT, defaultPaymentTermsDays: 7 });
    await business.saveProfile(VALID_BUSINESS_PROFILE_INPUT);
    const customers = new InMemoryCustomerRepository();
    mockDashboardStore = createDashboardStore(new InMemoryDashboardRepository());
    mockBusinessProfileStore = createBusinessProfileStore(business);
    mockInvoiceTypeStore = createInvoiceTypeStore(business);
    mockInvoiceSettingsStore = createInvoiceSettingsStore(business);
    mockCustomerStore = createCustomerStore(customers);
    mockBalancesStore = createCustomerBalancesStore(new InMemoryCustomerActivityRepository());
    useInvoiceDraftStore.getState().reset();

    const view = await renderFlow('Dashboard', {
      Dashboard: DashboardScreen as never,
      CustomerList: CustomerListScreen as never,
      CreateCustomer: CreateCustomerScreen as never,
    });

    await waitFor(() => expect(view.getByTestId('action-create-invoice')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-create-invoice'));
    await waitFor(() => expect(stackRouteNames()).toEqual(['Dashboard', 'CustomerList']));
    const draftBefore = useInvoiceDraftStore.getState();
    expect(draftBefore.mode).toBe('create');

    await waitFor(() => expect(view.getAllByTestId('action-create-customer').length).toBeGreaterThan(0));
    await fireEvent.press(view.getAllByTestId('action-create-customer')[0]);
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('field-name'), 'Quick Add Ltd');
    await fireEvent.press(view.getByTestId('save-customer'));

    await waitFor(() => expect(view.getByTestId('stub-screen-name').props.children).toBe('CreateInvoiceItems'));
    expect(view.getByTestId('stub-draft-customer').props.children).toBe('Quick Add Ltd');
    // Same stack as picking an existing customer: no leftover form or picker.
    expect(stackRouteNames()).toEqual(['Dashboard', 'CreateInvoiceItems']);

    const saved = await customers.list();
    expect(saved).toHaveLength(1);
    const draft = useInvoiceDraftStore.getState();
    expect(draft.customer?.id).toBe(saved[0].id);
    expect(draft.mode).toBe('create');
    expect(draft.dueDate).toBe(draftBefore.dueDate);
    expect(draft.terms).toBe(draftBefore.terms);

    // Back from Items returns to where the flow started.
    await fireEvent.press(view.getByTestId('stub-back'));
    await waitFor(() => expect(stackRouteNames()).toEqual(['Dashboard']));
  });
});

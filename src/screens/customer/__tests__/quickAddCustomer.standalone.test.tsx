import { fireEvent, waitFor } from '@testing-library/react-native';

import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { createCustomerBalancesStore } from '@/state/customerBalancesStore';
import { createCustomerStore } from '@/state/customerStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockCustomerStore: ReturnType<typeof createCustomerStore>;
let mockBalancesStore: ReturnType<typeof createCustomerBalancesStore>;

jest.mock('@/state/customerStore', () => ({
  ...jest.requireActual('@/state/customerStore'),
  useCustomerStore: (...args: unknown[]) => (mockCustomerStore as any)(...args),
}));
jest.mock('@/state/customerBalancesStore', () => ({
  ...jest.requireActual('@/state/customerBalancesStore'),
  useCustomerBalancesStore: (...args: unknown[]) => (mockBalancesStore as any)(...args),
}));

import { CreateCustomerScreen } from '../CreateCustomerScreen';
import { CustomerListScreen } from '../CustomerListScreen';
import { renderFlow, stackRouteNames } from '../quickAddCustomerFlowTestHarness';

/** One rendered flow per file. */
describe('Standalone customer creation (unchanged by BUG-02)', () => {
  it('Customers tab → New Customer → Save replaces the form with Customer Detail and never touches an invoice draft', async () => {
    const customers = new InMemoryCustomerRepository();
    mockCustomerStore = createCustomerStore(customers);
    mockBalancesStore = createCustomerBalancesStore(new InMemoryCustomerActivityRepository());
    useInvoiceDraftStore.getState().reset();

    const view = await renderFlow('CustomerList', {
      CustomerList: CustomerListScreen as never,
      CreateCustomer: CreateCustomerScreen as never,
    });

    await waitFor(() => expect(view.getAllByTestId('action-create-customer').length).toBeGreaterThan(0));
    await fireEvent.press(view.getAllByTestId('action-create-customer')[0]);
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-name'), 'Standalone Ltd');
    await fireEvent.press(view.getByTestId('save-customer'));

    await waitFor(() => expect(stackRouteNames()).toEqual(['CustomerList', 'CustomerDetail']));
    expect(await customers.list()).toHaveLength(1);
    expect(useInvoiceDraftStore.getState().customer).toBeNull();
    expect(useInvoiceDraftStore.getState().mode).toBeNull();
  });
});

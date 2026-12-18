import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, render, waitFor, within } from '@testing-library/react-native';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { EMPTY_CUSTOMER_INPUT, type CustomerActivityEntry } from '@/domain/customer/types';
import { createCustomerBalancesStore } from '@/state/customerBalancesStore';
import { createCustomerStore } from '@/state/customerStore';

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

import { CustomerListScreen } from '../CustomerListScreen';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const navigationRef = createNavigationContainerRef<any>();

/** Same shape as the app: the list is the root of a stack inside a tab, and stays mounted while another tab is open. */
function CustomersTab() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="CustomerList" component={CustomerListScreen as never} />
    </Stack.Navigator>
  );
}

function OtherTab() {
  return <View />;
}

/** R-01 — balances reload when the Customers tab is opened again, not only when the set of customers changes. */
describe('CustomerListScreen balances refresh on focus (R-01)', () => {
  it('shows a new invoice, and then its payment, when coming back to the tab', async () => {
    const repo = new InMemoryCustomerRepository();
    const alpha = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Alpha Co' });
    mockCustomerStore = createCustomerStore(repo);
    const entries: Record<string, CustomerActivityEntry[]> = { [alpha.id]: [] };
    // The in-memory repository copies its seed, so build it per read to see entries added later.
    mockBalancesStore = createCustomerBalancesStore({
      getSummary: (id, currency) => new InMemoryCustomerActivityRepository(entries).getSummary(id, currency),
      getHistory: (id, filter) => new InMemoryCustomerActivityRepository(entries).getHistory(id, filter),
    });

    const view = await render(
      <SafeAreaProvider
        initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}
      >
        <NavigationContainer ref={navigationRef}>
          <Tab.Navigator initialRouteName="Customers" screenOptions={{ headerShown: false }}>
            <Tab.Screen name="Customers" component={CustomersTab} />
            <Tab.Screen name="Other" component={OtherTab} />
          </Tab.Navigator>
        </NavigationContainer>
      </SafeAreaProvider>,
    );
    const row = () => within(view.getByTestId(`customer-row-${alpha.id}`));
    await waitFor(() => expect(row().getByText('Settled')).toBeTruthy());

    // A $100 invoice is created on another tab.
    await act(async () => navigationRef.navigate('Other'));
    entries[alpha.id].push({
      id: 'inv1',
      type: 'invoice',
      date: '2026-01-01T00:00:00.000Z',
      title: 'Invoice INV-1',
      amount: 100,
      status: 'unpaid',
    });
    await act(async () => navigationRef.navigate('Customers'));

    await waitFor(() => expect(row().getByText('100.00')).toBeTruthy());
    expect(row().getByText('Due')).toBeTruthy();
    expect(row().queryByText('Settled')).toBeNull();
    expect(within(view.getByTestId('customer-summary-bar')).getByText(/100\.00/)).toBeTruthy();

    // It is then paid in full on another tab.
    await act(async () => navigationRef.navigate('Other'));
    entries[alpha.id].push({
      id: 'pay1',
      type: 'payment',
      date: '2026-01-02T00:00:00.000Z',
      title: 'Payment for INV-1',
      amount: 100,
      status: 'Cash',
    });
    await act(async () => navigationRef.navigate('Customers'));

    await waitFor(() => expect(row().getByText('Settled')).toBeTruthy());
    expect(row().getByText('0.00')).toBeTruthy();
  });
});

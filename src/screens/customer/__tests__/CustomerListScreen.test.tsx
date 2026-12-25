import { Alert, StyleSheet } from 'react-native';
import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import React from 'react';

import { InMemoryCustomerActivityRepository } from '@/data/customerActivity/InMemoryCustomerActivityRepository';
import { createCustomerStore } from '@/state/customerStore';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { customerHasBillingHistoryMessage } from '@/domain/customer/errors';
import { EMPTY_CUSTOMER_INPUT, type CustomerActivityEntry } from '@/domain/customer/types';
import { dateSectionLabel } from '@/domain/shared/dateSections';
import { createCustomerBalancesStore } from '@/state/customerBalancesStore';
import { toast } from '@/state/toastStore';
import { lightColors } from '@/theme/colors';

let mockStore: ReturnType<typeof createCustomerStore>;
// Never wired to the real (SQLite-backed) repository in tests — same reason
// Dashboard's tests mock `businessProfileStore`: this screen's balance badges
// are a bonus, not what any of these tests assert on, so they're backed by
// an in-memory repository that defaults to "no activity" for every customer.
let mockBalancesStore: ReturnType<typeof createCustomerBalancesStore>;

jest.mock('@/state/customerStore', () => {
  const actual = jest.requireActual('@/state/customerStore');
  return {
    ...actual,
    useCustomerStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
  };
});

jest.mock('@/state/customerBalancesStore', () => {
  const actual = jest.requireActual('@/state/customerBalancesStore');
  return {
    ...actual,
    useCustomerBalancesStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockBalancesStore as any)(...args),
  };
});

import { CustomerListScreen } from '../CustomerListScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen(routeParams?: { onSelectCustomer?: (customer: never) => void }) {
  return render(
    <CustomerListScreen navigation={navigation as never} route={{ params: routeParams } as never} />,
  );
}

describe('CustomerListScreen', () => {
  beforeEach(() => {
    (navigation.navigate as jest.Mock).mockClear();
    (navigation.goBack as jest.Mock).mockClear();
    mockBalancesStore = createCustomerBalancesStore(new InMemoryCustomerActivityRepository());
  });

  it('shows an empty-state prompt when no customers exist', async () => {
    mockStore = createCustomerStore(new InMemoryCustomerRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('customer-list-empty')).toBeTruthy());
    // Nothing to search or filter yet, and the card's button is the only create action.
    expect(view.queryByTestId('customer-search')).toBeNull();
    expect(view.queryByTestId('customer-sort-toggle')).toBeNull();
    expect(view.queryByTestId('customer-filter-all')).toBeNull();
    expect(view.getAllByTestId('action-create-customer')).toHaveLength(1);
    expect(view.getByText('Add customer')).toBeTruthy();
    const examples = view.getByTestId('action-see-examples');
    expect(StyleSheet.flatten(examples.props.style)).toMatchObject({ borderWidth: 1, borderColor: lightColors.primary });
    await fireEvent.press(examples);
    expect(navigation.navigate).toHaveBeenCalledWith('ExampleInvoices');
  });

  it('does not offer the example invoices while picking a customer for an invoice', async () => {
    mockStore = createCustomerStore(new InMemoryCustomerRepository());
    const view = await renderScreen({ onSelectCustomer: jest.fn() });
    await waitFor(() => expect(view.getByTestId('customer-list-empty')).toBeTruthy());
    expect(view.queryByTestId('action-see-examples')).toBeNull();
  });

  it('lists saved customers', async () => {
    const repo = new InMemoryCustomerRepository();
    await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByText('Acme Co')).toBeTruthy());
  });

  it('shows date pills in every sort order without changing the order of the rows', async () => {
    const repo = new InMemoryCustomerRepository();
    const base = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Alpha' });
    jest.spyOn(repo, 'list').mockResolvedValue([
      { ...base, id: 'a', name: 'Alpha', createdAt: '2020-03-05T12:00:00.000Z' },
      { ...base, id: 'b', name: 'Bravo', createdAt: '2020-03-09T12:00:00.000Z' },
      { ...base, id: 'c', name: 'Charlie', createdAt: '2020-03-05T12:00:00.000Z' },
    ]);
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();
    const older = dateSectionLabel('2020-03-05T12:00:00.000Z');
    const newer = dateSectionLabel('2020-03-09T12:00:00.000Z');
    const shown = () =>
      view.getAllByText(new RegExp(`^(${older}|${newer}|Alpha|Bravo|Charlie)$`)).map((node) => node.props.children);

    await waitFor(() => expect(shown()).toEqual([newer, 'Bravo', older, 'Alpha', 'Charlie']));

    fireEvent.press(view.getByTestId('customer-sort-toggle')); // A-Z
    await waitFor(() => expect(shown()).toEqual([older, 'Alpha', newer, 'Bravo', older, 'Charlie']));

    fireEvent.press(view.getByTestId('customer-sort-toggle')); // Balance (all equal here)
    await waitFor(() => expect(view.getByText('Balance')).toBeTruthy());
    expect(shown()).toEqual([older, 'Alpha', newer, 'Bravo', older, 'Charlie']);
  });

  it('navigates to Create Customer', async () => {
    mockStore = createCustomerStore(new InMemoryCustomerRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-create-customer')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-create-customer'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateCustomer', undefined);
  });

  it('navigates to Customer Detail when tapping a row in normal mode', async () => {
    const repo = new InMemoryCustomerRepository();
    const created = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId(`customer-row-${created.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`customer-row-${created.id}`));
    expect(navigation.navigate).toHaveBeenCalledWith('CustomerDetail', { customerId: created.id });
  });

  it('calls onSelectCustomer and goes back when tapping a row in picker mode', async () => {
    const repo = new InMemoryCustomerRepository();
    const created = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const onSelectCustomer = jest.fn();
    const view = await renderScreen({ onSelectCustomer });

    await waitFor(() => expect(view.getByTestId(`customer-row-${created.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`customer-row-${created.id}`));

    expect(onSelectCustomer).toHaveBeenCalledWith(expect.objectContaining({ id: created.id }));
    expect(navigation.goBack).toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalledWith('CustomerDetail', expect.anything());
  });

  it('in picker mode, a newly created customer is selected exactly like a tapped row (picker closes first)', async () => {
    mockStore = createCustomerStore(new InMemoryCustomerRepository());
    const onSelectCustomer = jest.fn();
    (navigation.goBack as jest.Mock).mockClear();
    const view = await renderScreen({ onSelectCustomer });

    await waitFor(() => expect(view.getByTestId('action-create-customer')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-create-customer'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateCustomer', { onCreated: expect.any(Function) });

    const [, params] = (navigation.navigate as jest.Mock).mock.calls.find(([name]) => name === 'CreateCustomer')!;
    const created = { id: 'cust_new', name: 'New Co' };
    params.onCreated(created);
    expect(onSelectCustomer).toHaveBeenCalledWith(created);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect((navigation.goBack as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(onSelectCustomer.mock.invocationCallOrder[0]);
  });

  it('filters the list by search text', async () => {
    const repo = new InMemoryCustomerRepository();
    await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Globex Inc' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByText('Acme Co')).toBeTruthy());
    // BUG-09: the search box has a spoken name and the search role.
    expect(view.getByLabelText('Search customers')).toBe(view.getByTestId('customer-search'));
    expect(view.getByTestId('customer-search').props.accessibilityRole).toBe('search');
    fireEvent.changeText(view.getByTestId('customer-search'), 'globex');

    await waitFor(() => expect(view.queryByText('Acme Co')).toBeNull());
    expect(view.getByText('Globex Inc')).toBeTruthy();
  });

  it('navigates to Edit Customer when tapping the edit action', async () => {
    const repo = new InMemoryCustomerRepository();
    const created = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId(`customer-row-${created.id}-edit`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`customer-row-${created.id}-edit`));

    expect(navigation.navigate).toHaveBeenCalledWith('EditCustomer', { customerId: created.id });
  });

  it('deletes a customer after confirming', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        const destructive = buttons?.find((button) => button.style === 'destructive');
        destructive?.onPress?.();
      });

    const repo = new InMemoryCustomerRepository();
    const created = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId(`customer-row-${created.id}-delete`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`customer-row-${created.id}-delete`));

    await waitFor(() => expect(view.getByTestId('customer-list-empty')).toBeTruthy());
    alertSpy.mockRestore();
  });

  it('keeps a customer with billing history and explains why, without suggesting a retry (BUG-07)', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        const destructive = buttons?.find((button) => button.style === 'destructive');
        destructive?.onPress?.();
      });
    const toastSpy = jest.spyOn(toast, 'error');

    let linkedId = '';
    const repo = new InMemoryCustomerRepository([], (id) => id === linkedId);
    const created = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    linkedId = created.id;
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId(`customer-row-${created.id}-delete`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`customer-row-${created.id}-delete`));

    await waitFor(() =>
      expect(toastSpy).toHaveBeenCalledWith({
        title: "Can't delete this customer",
        message: customerHasBillingHistoryMessage('Acme Co'),
      }),
    );
    expect(customerHasBillingHistoryMessage('Acme Co')).not.toMatch(/try again/i);
    expect(view.getByText('Acme Co')).toBeTruthy();
    alertSpy.mockRestore();
    toastSpy.mockRestore();
  });

  it('shows a real outstanding balance and lets the Due/Settled pills filter by it', async () => {
    const repo = new InMemoryCustomerRepository();
    const paid = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    const owing = await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Zeta Ltd' });
    mockStore = createCustomerStore(repo);

    const entries: Record<string, CustomerActivityEntry[]> = {
      [owing.id]: [
        {
          id: 'inv1',
          type: 'invoice',
          date: '2026-01-01T00:00:00.000Z',
          title: 'Invoice INV-1',
          amount: 250,
          status: 'unpaid',
        },
      ],
    };
    mockBalancesStore = createCustomerBalancesStore(new InMemoryCustomerActivityRepository(entries));

    const view = await renderScreen();

    await waitFor(() =>
      expect(within(view.getByTestId(`customer-row-${owing.id}`)).getByText('250.00')).toBeTruthy(),
    );
    expect(within(view.getByTestId(`customer-row-${paid.id}`)).getByText('0.00')).toBeTruthy();

    fireEvent.press(view.getByTestId('customer-filter-settled'));
    await waitFor(() => expect(view.queryByText('Zeta Ltd')).toBeNull());
    expect(view.getByText('Acme Co')).toBeTruthy();

    fireEvent.press(view.getByTestId('customer-filter-due'));
    await waitFor(() => expect(view.queryByText('Acme Co')).toBeNull());
    expect(view.getByText('Zeta Ltd')).toBeTruthy();
  });

  it('offers "Clear search" when a search matches no customers', async () => {
    const repo = new InMemoryCustomerRepository();
    await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByText('Acme Co')).toBeTruthy());
    fireEvent.changeText(view.getByTestId('customer-search'), 'zzz');

    await waitFor(() => expect(view.getByTestId('customer-list-no-filter-matches')).toBeTruthy());
    // Records still exist, so the search bar and floating button stay put.
    expect(view.getByTestId('customer-search')).toBeTruthy();
    expect(view.getByTestId('action-create-customer')).toBeTruthy();
    fireEvent.press(view.getByText('Clear search'));
    await waitFor(() => expect(view.getByText('Acme Co')).toBeTruthy());
  });

  it('offers "Clear filters" when a status filter matches no customers', async () => {
    const repo = new InMemoryCustomerRepository();
    await repo.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Acme Co' });
    mockStore = createCustomerStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByText('Acme Co')).toBeTruthy());
    fireEvent.press(view.getByTestId('customer-filter-due'));

    await waitFor(() => expect(view.getByTestId('customer-list-no-filter-matches')).toBeTruthy());
    fireEvent.press(view.getByText('Clear filters'));
    await waitFor(() => expect(view.getByText('Acme Co')).toBeTruthy());
  });
});

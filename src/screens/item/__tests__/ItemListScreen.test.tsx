import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { createItemStore } from '@/state/itemStore';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { EMPTY_ITEM_INPUT } from '@/domain/item/types';
import { toast } from '@/state/toastStore';

let mockStore: ReturnType<typeof createItemStore>;

jest.mock('@/state/itemStore', () => {
  const actual = jest.requireActual('@/state/itemStore');
  return {
    ...actual,
    useItemStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
  };
});

import { ItemListScreen } from '../ItemListScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen(routeParams?: {
  onSelectItem?: (item: never) => void;
  requiredPricingMethodId?: string;
}) {
  return render(
    <ItemListScreen navigation={navigation as never} route={{ params: routeParams } as never} />,
  );
}

describe('ItemListScreen', () => {
  beforeEach(() => {
    (navigation.navigate as jest.Mock).mockClear();
    (navigation.goBack as jest.Mock).mockClear();
  });

  it('shows an empty-state prompt when no items exist', async () => {
    mockStore = createItemStore(new InMemoryItemRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('item-list-empty')).toBeTruthy());
  });

  it('lists saved items', async () => {
    const repo = new InMemoryItemRepository();
    await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe', defaultPrice: 10 });
    mockStore = createItemStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByText('Steel Pipe')).toBeTruthy());
  });

  it('navigates to Create Item', async () => {
    mockStore = createItemStore(new InMemoryItemRepository());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('action-create-item')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-create-item'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateItem', undefined);
  });

  it('navigates to Edit Item when tapping a row in normal mode', async () => {
    const repo = new InMemoryItemRepository();
    const created = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe' });
    mockStore = createItemStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId(`item-row-${created.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`item-row-${created.id}`));
    expect(navigation.navigate).toHaveBeenCalledWith('EditItem', { itemId: created.id });
  });

  it('navigates to Edit Item when tapping the edit button in picker mode', async () => {
    const repo = new InMemoryItemRepository();
    const created = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe' });
    mockStore = createItemStore(repo);
    const onSelectItem = jest.fn();
    const view = await renderScreen({ onSelectItem });

    await waitFor(() => expect(view.getByTestId(`item-row-${created.id}-edit`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`item-row-${created.id}-edit`));

    expect(navigation.navigate).toHaveBeenCalledWith('EditItem', { itemId: created.id });
    expect(onSelectItem).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it('calls onSelectItem and goes back when tapping a row in picker mode', async () => {
    const repo = new InMemoryItemRepository();
    const created = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe' });
    mockStore = createItemStore(repo);
    const onSelectItem = jest.fn();
    const view = await renderScreen({ onSelectItem });

    await waitFor(() => expect(view.getByTestId(`item-row-${created.id}`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`item-row-${created.id}`));

    expect(onSelectItem).toHaveBeenCalledWith(expect.objectContaining({ id: created.id }));
    expect(navigation.goBack).toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalledWith('EditItem', expect.anything());
  });

  it('in picker mode, a newly created item is added exactly like a tapped row and the picker closes', async () => {
    mockStore = createItemStore(new InMemoryItemRepository());
    const onSelectItem = jest.fn();
    (navigation.goBack as jest.Mock).mockClear();
    const view = await renderScreen({ onSelectItem });

    await waitFor(() => expect(view.getByTestId('action-create-item')).toBeTruthy());
    fireEvent.press(view.getByTestId('action-create-item'));
    expect(navigation.navigate).toHaveBeenCalledWith('CreateItem', { onCreated: expect.any(Function) });

    const [, params] = (navigation.navigate as jest.Mock).mock.calls.find(([name]) => name === 'CreateItem')!;
    const created = { ...EMPTY_ITEM_INPUT, id: 'item_new', name: 'New Gadget' };
    params.onCreated(created);
    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem).toHaveBeenCalledWith(created);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('filters the list by search text', async () => {
    const repo = new InMemoryItemRepository();
    await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe' });
    await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Wood Plank' });
    mockStore = createItemStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByText('Steel Pipe')).toBeTruthy());
    // BUG-09: the search box has a spoken name and the search role.
    expect(view.getByLabelText('Search items')).toBe(view.getByTestId('item-search'));
    expect(view.getByTestId('item-search').props.accessibilityRole).toBe('search');
    fireEvent.changeText(view.getByTestId('item-search'), 'wood');

    await waitFor(() => expect(view.queryByText('Steel Pipe')).toBeNull());
    expect(view.getByText('Wood Plank')).toBeTruthy();
  });

  it('deletes an item after confirming', async () => {
    const alertSpy = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_title, _message, buttons) => {
        const destructive = buttons?.find((button) => button.style === 'destructive');
        destructive?.onPress?.();
      });

    const repo = new InMemoryItemRepository();
    const created = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe' });
    mockStore = createItemStore(repo);
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId(`item-row-${created.id}-delete`)).toBeTruthy());
    fireEvent.press(view.getByTestId(`item-row-${created.id}-delete`));

    await waitFor(() => expect(view.getByTestId('item-list-empty')).toBeTruthy());
    alertSpy.mockRestore();
  });

  // §15 of the brief: the invoice item picker only shows/accepts items of the
  // invoice's own Pricing Method.
  describe('invoice-picker compatibility guard (requiredPricingMethodId)', () => {
    it('locks the list to the required method and shows no filter chips', async () => {
      const repo = new InMemoryItemRepository();
      await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Rice', invoiceTypeId: 'weight' });
      await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Flooring', invoiceTypeId: 'area' });
      mockStore = createItemStore(repo);
      const view = await renderScreen({ onSelectItem: jest.fn(), requiredPricingMethodId: 'weight' });

      await waitFor(() => expect(view.getByTestId('item-type-filter-locked')).toBeTruthy());
      expect(view.getByText('Rice')).toBeTruthy();
      expect(view.queryByText('Flooring')).toBeNull();
      expect(view.queryByTestId('item-type-filter')).toBeNull();
    });

    it('refuses to select an incompatible item and explains why', async () => {
      const repo = new InMemoryItemRepository();
      const areaItem = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Flooring', invoiceTypeId: 'area' });
      mockStore = createItemStore(repo);
      const onSelectItem = jest.fn();
      const toastSpy = jest.spyOn(toast, 'show');
      // Bypass the list's own filter to simulate a stale/legacy row still being reachable.
      mockStore.getState().load = async () => {
        mockStore.setState({ items: [areaItem], status: 'ready' });
      };
      const view = await renderScreen({ onSelectItem, requiredPricingMethodId: 'weight' });
      await waitFor(() => expect(view.getByTestId('item-type-filter-locked')).toBeTruthy());

      fireEvent.press(view.getByTestId(`item-row-${areaItem.id}`));

      expect(onSelectItem).not.toHaveBeenCalled();
      expect(navigation.goBack).not.toHaveBeenCalled();
      expect(toastSpy).toHaveBeenCalledWith(
        'error',
        expect.objectContaining({
          title: 'Incompatible pricing method',
          message: expect.stringContaining('Area pricing and cannot be added to this Weight invoice'),
        }),
      );
      toastSpy.mockRestore();
    });
  });
});

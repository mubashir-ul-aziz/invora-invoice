import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { EMPTY_ITEM_INPUT } from '@/domain/item/types';
import { contextualMenuItems, pressContextualAction, withContextualMenu } from '@/lib/testing/contextualMenu';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { createItemStore } from '@/state/itemStore';

let mockItemStore: ReturnType<typeof createItemStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;

jest.mock('@/state/itemStore', () => {
  const actual = jest.requireActual('@/state/itemStore');
  return {
    ...actual,
    useItemStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockItemStore as any)(...args),
  };
});

jest.mock('@/state/invoiceTypeStore', () => {
  const actual = jest.requireActual('@/state/invoiceTypeStore');
  return {
    ...actual,
    useInvoiceTypeStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockInvoiceTypeStore as any)(...args),
  };
});

import { EditItemScreen } from '../EditItemScreen';

describe('EditItemScreen delete (header ☰ menu)', () => {
  beforeEach(() => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
  });

  async function setUp() {
    const repo = new InMemoryItemRepository();
    const created = await repo.create({ ...EMPTY_ITEM_INPUT, name: 'Steel Pipe', defaultPrice: 10 });
    mockItemStore = createItemStore(repo);
    const navigation = withContextualMenu({ navigate: jest.fn(), goBack: jest.fn() });
    const view = await render(
      <EditItemScreen navigation={navigation as never} route={{ params: { itemId: created.id } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-name').props.value).toBe('Steel Pipe'));
    return { repo, created, navigation, view };
  }

  it('Delete Item is a destructive menu action; Save stays on screen', async () => {
    const { navigation, view } = await setUp();

    expect(contextualMenuItems(navigation)).toEqual([
      expect.objectContaining({ key: 'delete', label: 'Delete Item', destructive: true, testID: 'action-delete-item' }),
    ]);
    expect(view.getByTestId('save-item')).toBeTruthy();
    expect(view.getByTestId('action-save-top')).toBeTruthy();
  });

  it('still asks for confirmation; "Keep" keeps the item', async () => {
    const { repo, created, navigation, view } = await setUp();

    await pressContextualAction(navigation, 'action-delete-item');
    await waitFor(() => expect(view.getByTestId('confirm-delete-modal')).toBeTruthy());
    await fireEvent.press(view.getByTestId('cancel-delete-btn'));

    expect(await repo.getById(created.id)).not.toBeNull();
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it('confirming deletes the item and returns to the item list', async () => {
    const { repo, created, navigation, view } = await setUp();

    await pressContextualAction(navigation, 'action-delete-item');
    await fireEvent.press(view.getByTestId('confirm-delete-btn'));

    await waitFor(async () => expect(await repo.getById(created.id)).toBeNull());
    expect(navigation.navigate).toHaveBeenCalledWith('ItemList');
  });
});

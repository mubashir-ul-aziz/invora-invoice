import { fireEvent, waitFor } from '@testing-library/react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import { EMPTY_ITEM_INPUT } from '@/domain/item/types';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { createInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { createItemStore } from '@/state/itemStore';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockItemStore: ReturnType<typeof createItemStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;
let mockInvoiceSettingsStore: ReturnType<typeof createInvoiceSettingsStore>;

// The catalog button is hidden in the app (`invoiceItemsVisibility`); re-enable it here to keep
// proving the saved-item flow still works end to end.
jest.mock('@/screens/invoice/invoiceItemsVisibility', () => ({ SHOW_CATALOG_ADD_BUTTON: true }));
jest.mock('@/state/itemStore', () => ({
  ...jest.requireActual('@/state/itemStore'),
  useItemStore: (...args: unknown[]) => (mockItemStore as any)(...args),
}));
jest.mock('@/state/invoiceTypeStore', () => ({
  ...jest.requireActual('@/state/invoiceTypeStore'),
  useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
}));
jest.mock('@/state/invoiceSettingsStore', () => ({
  ...jest.requireActual('@/state/invoiceSettingsStore'),
  useInvoiceSettingsStore: (...args: unknown[]) => (mockInvoiceSettingsStore as any)(...args),
}));

import { CreateInvoiceItemsScreen } from '@/screens/invoice/CreateInvoiceItemsScreen';
import { renderFlow, stackRouteNames } from '@/navigation/realStackTestHarness';
import { CreateItemScreen } from '../CreateItemScreen';
import { ItemListScreen } from '../ItemListScreen';

/** One rendered flow per file. */
describe('Item picker from the invoice: Cancel and existing items (BUG-11)', () => {
  it('Cancel on Create Item returns to the catalog with nothing added; picking an existing item adds one line and returns', async () => {
    const business = new InMemoryBusinessRepository();
    const items = new InMemoryItemRepository();
    const existing = await items.create({ ...EMPTY_ITEM_INPUT, name: 'Catalog Widget', defaultPrice: 5 });
    mockItemStore = createItemStore(items);
    mockInvoiceTypeStore = createInvoiceTypeStore(business);
    mockInvoiceSettingsStore = createInvoiceSettingsStore(business);
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
    useInvoiceDraftStore.getState().setCustomer({ ...EMPTY_CUSTOMER_INPUT, id: 'cust_1', name: 'Acme Co' } as never);

    const view = await renderFlow('CreateInvoiceItems', {
      CreateInvoiceItems: CreateInvoiceItemsScreen as never,
      ItemList: ItemListScreen as never,
      CreateItem: CreateItemScreen as never,
    });

    await waitFor(() => expect(view.getByTestId('action-add-item')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-add-item'));
    await waitFor(() => expect(view.getByTestId('action-create-item')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-create-item'));
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-name'), 'Abandoned');
    await fireEvent.press(view.getByTestId('action-cancel'));

    await waitFor(() => expect(stackRouteNames()).toEqual(['CreateInvoiceItems', 'ItemList']));
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    expect(await items.list()).toHaveLength(1);

    await waitFor(() => expect(view.getByTestId(`item-row-${existing.id}`)).toBeTruthy());
    await fireEvent.press(view.getByTestId(`item-row-${existing.id}`));

    await waitFor(() => expect(stackRouteNames()).toEqual(['CreateInvoiceItems']));
    expect(useInvoiceDraftStore.getState().items.map((line) => line.itemName)).toEqual(['Catalog Widget']);
  });
});

import { fireEvent, waitFor } from '@testing-library/react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { createItemStore } from '@/state/itemStore';

/* eslint-disable @typescript-eslint/no-explicit-any */
let mockItemStore: ReturnType<typeof createItemStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;

jest.mock('@/state/itemStore', () => ({
  ...jest.requireActual('@/state/itemStore'),
  useItemStore: (...args: unknown[]) => (mockItemStore as any)(...args),
}));
jest.mock('@/state/invoiceTypeStore', () => ({
  ...jest.requireActual('@/state/invoiceTypeStore'),
  useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
}));

import { renderFlow, stackRouteNames } from '@/navigation/realStackTestHarness';
import { CreateItemScreen } from '../CreateItemScreen';
import { ItemListScreen } from '../ItemListScreen';

/** One rendered flow per file. */
describe('Standalone catalog item creation (unchanged by BUG-11)', () => {
  it('Items tab → Add Item → Save returns to the catalog showing the new item, without touching any invoice draft', async () => {
    const items = new InMemoryItemRepository();
    mockItemStore = createItemStore(items);
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();

    const view = await renderFlow('ItemList', { ItemList: ItemListScreen as never, CreateItem: CreateItemScreen as never });

    await waitFor(() => expect(view.getByTestId('action-create-item')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-create-item'));
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-name'), 'Solo Item');
    await fireEvent.changeText(view.getByTestId('field-defaultPrice'), '9.99');
    await fireEvent.press(view.getByTestId('save-item'));

    await waitFor(() => expect(stackRouteNames()).toEqual(['ItemList']));
    const saved = await items.list();
    expect(saved.map((item) => item.name)).toEqual(['Solo Item']);
    await waitFor(() => expect(view.getByTestId(`item-row-${saved[0].id}`)).toBeTruthy());
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    expect(useInvoiceDraftStore.getState().mode).toBeNull();
  });
});

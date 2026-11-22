import { fireEvent, waitFor } from '@testing-library/react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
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
describe('Creating a catalog item from the invoice Items step (BUG-11)', () => {
  it('adds exactly one line, returns straight to Items, and keeps existing lines, customer and pricing method', async () => {
    const business = new InMemoryBusinessRepository();
    const items = new InMemoryItemRepository();
    await items.create({ ...EMPTY_ITEM_INPUT, name: 'Catalog Widget', defaultPrice: 5 });
    mockItemStore = createItemStore(items);
    mockInvoiceTypeStore = createInvoiceTypeStore(business);
    mockInvoiceSettingsStore = createInvoiceSettingsStore(business);

    const draft = useInvoiceDraftStore.getState();
    draft.reset();
    draft.startCreate({ invoiceTypeId: 'general' });
    draft.setCustomer({ ...EMPTY_CUSTOMER_INPUT, id: 'cust_1', name: 'Acme Co' } as never);
    draft.addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Existing Line', quantity: 2, unitPrice: 10 });

    const view = await renderFlow('CreateInvoiceItems', {
      CreateInvoiceItems: CreateInvoiceItemsScreen as never,
      ItemList: ItemListScreen as never,
      CreateItem: CreateItemScreen as never,
    });

    await waitFor(() => expect(view.getByTestId('action-add-item')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-add-item'));
    await waitFor(() => expect(stackRouteNames()).toEqual(['CreateInvoiceItems', 'ItemList']));

    await waitFor(() => expect(view.getByTestId('action-create-item')).toBeTruthy());
    await fireEvent.press(view.getByTestId('action-create-item'));
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-name'), 'New Gadget');
    await fireEvent.changeText(view.getByTestId('field-defaultPrice'), '12.345');

    // Two rapid taps on Save.
    const save = view.getByTestId('save-item');
    await Promise.all([fireEvent.press(save), fireEvent.press(save)]);

    await waitFor(() => expect(stackRouteNames()).toEqual(['CreateInvoiceItems']));
    const after = useInvoiceDraftStore.getState();
    expect(after.items.map((line) => line.itemName)).toEqual(['Existing Line', 'New Gadget']);
    expect(after.items[0].quantity).toBe(2);
    expect(after.items[1].unitPrice).toBe(12.345);
    expect(after.customer?.name).toBe('Acme Co');
    expect(after.invoiceTypeId).toBe('general');
    expect((await items.list()).map((item) => item.name).sort()).toEqual(['Catalog Widget', 'New Gadget']);
    await waitFor(() => expect(view.getByTestId('invoice-line-1')).toBeTruthy());
  });
});

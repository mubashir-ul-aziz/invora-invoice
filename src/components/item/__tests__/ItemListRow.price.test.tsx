import { render } from '@testing-library/react-native';
import React from 'react';

import { ItemListRow } from '@/components/item/ItemListRow';
import { EMPTY_ITEM_INPUT, type Item } from '@/domain/item/types';
import { InvoiceCurrencyProvider } from '@/state/currencyContext';

function makeItem(overrides: Partial<Item>): Item {
  return { ...EMPTY_ITEM_INPUT, id: 'i1', name: 'Bolt', createdAt: '', updatedAt: '', ...overrides } as Item;
}

async function renderRow(item: Item, currency = 'USD') {
  return render(
    <InvoiceCurrencyProvider currency={currency}>
      <ItemListRow item={item} onPress={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()} testID="item" />
    </InvoiceCurrencyProvider>,
  );
}

/** Unit prices show at most 2 decimals, truncated and never rounded (TC-INV-024, replacing M-07's up-to-4 decimals). */
describe('ItemListRow price (TC-INV-024)', () => {
  it.each([
    [1.1234, '$1.12'],
    [33.339, '$33.33'],
    [3.99, '$3.99'],
    [5, '$5.00'],
    [1234.5678, '$1,234.56'],
    [0, '$0.00'],
  ])('shows unit price %p as %s (truncated, not rounded)', async (price, expected) => {
    const view = await renderRow(makeItem({ defaultPrice: price, priceMode: 'unit' }));
    expect(view.getByText(expected)).toBeTruthy();
  });

  it('treats an item with no price mode as a unit price', async () => {
    const view = await renderRow(makeItem({ defaultPrice: 1.1234, priceMode: undefined }));
    expect(view.getByText('$1.12')).toBeTruthy();
  });

  it('uses the current currency symbol', async () => {
    const view = await renderRow(makeItem({ defaultPrice: 2.509 }), 'EUR');
    expect(view.getByText('€2.50')).toBeTruthy();
  });

  it('keeps a "Total price" item at 2 decimals (it is a money total)', async () => {
    const view = await renderRow(makeItem({ defaultPrice: 49.5, priceMode: 'total' }));
    expect(view.getByText('$49.50')).toBeTruthy();
    expect(view.getByText('Total price')).toBeTruthy();
  });
});

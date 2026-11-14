import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { expectEveryInputNamed } from '@/lib/testing/expectEveryInputNamed';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryItemRepository } from '@/data/item/InMemoryItemRepository';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { createItemStore } from '@/state/itemStore';

let mockItemStore: ReturnType<typeof createItemStore>;
let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;

jest.mock('@/state/itemStore', () => {
  const actual = jest.requireActual('@/state/itemStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useItemStore: (...args: unknown[]) => (mockItemStore as any)(...args),
  };
});

jest.mock('@/state/invoiceTypeStore', () => {
  const actual = jest.requireActual('@/state/invoiceTypeStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
  };
});

import { CreateItemScreen } from '../CreateItemScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** Non-submitting checks only (see the codebase-wide note on react-hook-form's async resolver). */
/** One render per file. */
describe('CreateItemScreen input names (BUG-09)', () => {
  it('names every item input, including SKU, price, custom tax rate and description', async () => {
    mockItemStore = createItemStore(new InMemoryItemRepository());
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    const view = await render(<CreateItemScreen navigation={navigation as never} route={{ params: undefined } as never} />);
    await waitFor(() => expect(view.getByTestId('field-name')).toBeTruthy());

    const names = expectEveryInputNamed(view);
    expect(names).toEqual(
      expect.arrayContaining(['SKU', 'Tax / VAT rate percent', 'Item description, optional']),
    );
  });
});

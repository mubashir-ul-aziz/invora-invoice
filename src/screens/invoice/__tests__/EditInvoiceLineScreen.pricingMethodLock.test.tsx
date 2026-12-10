import { render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { EMPTY_INVOICE_ITEM_INPUT } from '@/domain/invoice/types';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';

let mockInvoiceTypeStore: ReturnType<typeof createInvoiceTypeStore>;

jest.mock('@/state/invoiceTypeStore', () => {
  const actual = jest.requireActual('@/state/invoiceTypeStore');
  return {
    ...actual,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    useInvoiceTypeStore: (...args: unknown[]) => (mockInvoiceTypeStore as any)(...args),
  };
});

import { EditInvoiceLineScreen } from '../EditInvoiceLineScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderLine(lineIndex: number | null) {
  return render(
    <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex } } as never} />,
  );
}

/**
 * Once an invoice has at least one item, the Pricing Method is locked inside
 * the line-item form. It can only be changed from the invoice's own Pricing
 * Method picker (CreateInvoiceItemsScreen), which asks for confirmation.
 */
describe('EditInvoiceLineScreen pricing method lock', () => {
  beforeEach(() => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
  });

  it('first item on an empty invoice: pricing method is an editable dropdown', async () => {
    const view = await renderLine(null);
    await waitFor(() => expect(view.getByTestId('field-pricingMethod-trigger')).toBeTruthy());
    expect(view.queryByTestId('field-pricingMethod-readonly')).toBeNull();
  });

  it('adding another item once one exists: pricing method is read-only', async () => {
    useInvoiceDraftStore.getState().addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget' });
    const view = await renderLine(null);
    await waitFor(() => expect(view.getByTestId('field-pricingMethod-readonly')).toBeTruthy());
    expect(view.queryByTestId('field-pricingMethod-trigger')).toBeNull();
  });

  it('editing an existing item: pricing method is read-only', async () => {
    useInvoiceDraftStore.getState().addLine({ ...EMPTY_INVOICE_ITEM_INPUT, itemName: 'Widget' });
    const view = await renderLine(0);
    await waitFor(() => expect(view.getByTestId('field-pricingMethod-readonly')).toBeTruthy());
    expect(view.queryByTestId('field-pricingMethod-trigger')).toBeNull();
  });
});

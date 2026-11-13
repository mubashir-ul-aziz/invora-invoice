import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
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

/** One submitting flow per file — see the codebase-wide note on react-hook-form's async resolver. */
describe('EditInvoiceLineScreen required quantity (BUG-05, Custom)', () => {
  it('a Custom method whose field set includes Quantity rejects a cleared quantity', async () => {
    const business = new InMemoryBusinessRepository();
    await business.saveInvoiceTypeSelection({
      invoiceTypeId: 'custom',
      customFieldKeys: ['itemName', 'quantity', 'unitPrice', 'tax'],
    });
    mockInvoiceTypeStore = createInvoiceTypeStore(business);
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'custom' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-quantity')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Consulting');
    await fireEvent.changeText(view.getByTestId('field-quantity'), '');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    await fireEvent.press(view.getByTestId('save-invoice-line'));

    await waitFor(() => expect(view.getByText('Quantity is required.')).toBeTruthy());
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

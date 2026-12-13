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
describe('EditInvoiceLineScreen required quantity (BUG-05, General)', () => {
  it('a cleared quantity shows "Quantity is required." and blocks saving; a decimal quantity then saves as typed', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-quantity')).toBeTruthy());
    // A new line's quantity opens empty, with a placeholder hint instead of a default of 1 (M-08).
    expect(view.getByTestId('field-quantity').props.value).toBe('');
    expect(view.getByTestId('field-quantity').props.placeholder).toBe('0');

    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Widget');
    await fireEvent.changeText(view.getByTestId('field-quantity'), '');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    await fireEvent.press(view.getByTestId('field-unit-trigger'));
    await fireEvent.press(view.getByTestId('field-unit-option-pcs'));
    // The live preview doesn't pretend the cleared field is 1.
    expect(view.getByTestId('invoice-line-preview-subtotal').props.children).not.toMatch(/10\.00/);

    await fireEvent.press(view.getByTestId('save-invoice-line'));
    await waitFor(() => expect(view.getByText('Quantity is required.')).toBeTruthy());
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(view.getByTestId('field-quantity').props.value).toBe('');

    await fireEvent.changeText(view.getByTestId('field-quantity'), '2.5');
    await waitFor(() => expect(view.queryByText('Quantity is required.')).toBeNull());
    await fireEvent.press(view.getByTestId('save-invoice-line'));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const items = useInvoiceDraftStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].quantity).toBe(2.5);
    expect(items[0].unitPrice).toBe(10);
  });
});

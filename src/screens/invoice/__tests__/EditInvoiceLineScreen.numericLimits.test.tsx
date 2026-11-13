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
describe('EditInvoiceLineScreen numeric limits (BUG-06)', () => {
  it('never previews exponent notation, keeps the typed value, blocks saving with a clear message', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-unitPrice')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Huge');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '1000000000000000000000');

    const preview = view.getByTestId('invoice-line-total-preview');
    const previewText = JSON.stringify(preview.props.children === undefined ? '' : view.toJSON());
    expect(previewText).not.toMatch(/e\+\d/);
    expect(view.getByTestId('invoice-line-preview-subtotal').props.children).toBe('—');
    expect(view.getByTestId('invoice-line-preview-out-of-range')).toBeTruthy();

    await fireEvent.press(view.getByTestId('save-invoice-line'));
    await waitFor(() => expect(view.getByText("Unit price can't be more than 9,999,999,999.99.")).toBeTruthy());
    expect(view.getByTestId('field-unitPrice').props.value).toBe('1000000000000000000000');
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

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

/** QA BUG-02 (V-06): a negative quantity is reported as such — not as a "too large" total — and is never saved. One submitting flow per file. */
describe('EditInvoiceLineScreen invalid input (QA BUG-02)', () => {
  it('shows the real problem, not "too large", and blocks the save', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-unitPrice')).toBeTruthy());

    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Widget');
    await fireEvent.changeText(view.getByTestId('field-quantity'), '-5');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '20');

    expect(view.getByTestId('invoice-line-preview-invalid')).toBeTruthy();
    expect(view.queryByTestId('invoice-line-preview-out-of-range')).toBeNull();
    expect(view.queryByText('Amounts are too large to preview')).toBeNull();
    expect(view.getByTestId('invoice-line-preview-subtotal').props.children).toBe('—');

    await fireEvent.press(view.getByTestId('save-invoice-line'));
    await waitFor(() => expect(view.getByText("Quantity can't be negative.")).toBeTruthy());
    expect(view.queryByText(/This line's total can't be more than/)).toBeNull();
    expect(useInvoiceDraftStore.getState().items).toHaveLength(0);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

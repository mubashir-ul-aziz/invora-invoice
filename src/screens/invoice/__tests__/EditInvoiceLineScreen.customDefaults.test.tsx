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
describe('EditInvoiceLineScreen Custom defaults on a fresh install (BUG-04)', () => {
  it('shows Quantity and Tax for a never-configured Custom method and saves them on the line', async () => {
    // Fresh install: no invoice type selection has ever been saved.
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'custom' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
    expect(view.getByTestId('field-quantity')).toBeTruthy();
    expect(view.getByTestId('field-unitPrice')).toBeTruthy();
    expect(view.getByTestId('field-taxPercent')).toBeTruthy();

    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Consulting');
    await fireEvent.changeText(view.getByTestId('field-quantity'), '3');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '100');
    await fireEvent.changeText(view.getByTestId('field-taxPercent'), '10');
    await fireEvent.press(view.getByTestId('save-invoice-line'));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const [line] = useInvoiceDraftStore.getState().items;
    expect(line.quantity).toBe(3);
    expect(line.unitPrice).toBe(100);
    expect(line.taxPercent).toBe(10);
  });
});

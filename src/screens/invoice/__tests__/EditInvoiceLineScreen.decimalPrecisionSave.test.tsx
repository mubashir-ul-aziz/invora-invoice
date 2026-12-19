import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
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

const renderScreen = (lineIndex: number | null) =>
  render(<EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex } } as never} />);

/** One submitting test per file — see the codebase-wide note on react-hook-form's async resolver. */
describe('EditInvoiceLineScreen save (TC-INV-024)', () => {
  it('saves the exact carried-over area, and reopening the line shows it exactly at the same price', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'area' });

    const view = await renderScreen(null);
    await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Office floor');
    await fireEvent.changeText(view.getByTestId('field-length'), '3.5');
    await fireEvent.changeText(view.getByTestId('field-width'), '2.25');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement').props.value).toBe('7.875'));
    await fireEvent.press(view.getByTestId('save-invoice-line'));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const [saved] = useInvoiceDraftStore.getState().items;
    expect(saved).toEqual(expect.objectContaining({ measurementMode: 'total', totalMeasurement: 7.875 }));
    expect(calculateLineTotal(toLineCalcInput(saved), 'area').lineTotal).toBe(78.75);
    await view.unmount();

    const reopened = await renderScreen(0);
    await waitFor(() => expect(reopened.getByTestId('field-totalMeasurement').props.value).toBe('7.875'));
    expect(reopened.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$78.75');
  });
});

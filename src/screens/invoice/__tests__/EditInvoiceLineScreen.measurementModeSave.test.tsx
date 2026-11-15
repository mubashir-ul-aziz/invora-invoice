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

/** One submitting test per file — see the codebase-wide note on react-hook-form's async resolver. */
describe('EditInvoiceLineScreen save (Enter Total)', () => {
  it('saves an Area line from its direct total, even with a stale invalid dimension left behind', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'area' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
    fireEvent.changeText(view.getByTestId('field-itemName'), 'Office floor');
    fireEvent.changeText(view.getByTestId('field-length'), '12');
    fireEvent.changeText(view.getByTestId('field-width'), 'abc');
    fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement')).toBeTruthy());
    fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '144');
    fireEvent.press(view.getByTestId('save-invoice-line'));

    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    const [saved] = useInvoiceDraftStore.getState().items;
    expect(saved).toEqual(
      expect.objectContaining({ measurementMode: 'total', totalMeasurement: 144, length: 12, width: null, lengthUnit: 'm' }),
    );
    expect(calculateLineTotal(toLineCalcInput(saved), 'area').subtotal).toBe(1440);
  });
});

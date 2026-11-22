import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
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
describe('EditInvoiceLineScreen save (unit from another pricing method)', () => {
  it('saves a Weight line with a Time unit picked from All Units — no validation error, same total, unit kept as chosen', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'weight' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-weight')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Crane hire');
    await fireEvent.changeText(view.getByTestId('field-weight'), '4');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '25');

    await fireEvent.press(view.getByTestId('field-weightUnit-trigger'));
    await fireEvent.press(view.getByTestId('field-weightUnit-all-units'));
    await waitFor(() => expect(view.getByTestId('field-weightUnit-option-hour')).toBeTruthy());
    await fireEvent.press(view.getByTestId('field-weightUnit-option-hour'));

    await fireEvent.press(view.getByTestId('save-invoice-line'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());
    expect(view.queryByTestId('field-weightUnit-error')).toBeNull();

    const [saved] = useInvoiceDraftStore.getState().items;
    expect(saved).toEqual(expect.objectContaining({ weight: 4, weightUnit: 'hour', unitPrice: 25 }));
    // Unit is a label only — no conversion: 4 × 25.
    expect(calculateLineTotal(toLineCalcInput(saved), 'weight').subtotal).toBe(100);
    expect(describeLineMeasurement('weight', saved)).toBe('4 hour');
  });
});

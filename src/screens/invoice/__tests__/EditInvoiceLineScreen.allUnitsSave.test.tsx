import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import { getPdfItemColumns } from '@/domain/pdf/itemColumns';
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
describe('EditInvoiceLineScreen save (unit from All Units)', () => {
  it('saves a Quantity line with a unit picked from All Units — same total, unit shown as chosen on the line and PDF', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'quantity' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-itemName'), 'Saffron');
    await fireEvent.changeText(view.getByTestId('field-quantity'), '3');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '12.5');

    await fireEvent.press(view.getByTestId('field-unit-trigger'));
    await fireEvent.press(view.getByTestId('field-unit-all-units'));
    await waitFor(() => expect(view.getByTestId('field-unit-option-oz')).toBeTruthy());
    await fireEvent.press(view.getByTestId('field-unit-option-oz'));

    await fireEvent.press(view.getByTestId('save-invoice-line'));
    await waitFor(() => expect(navigation.goBack).toHaveBeenCalled());

    const [saved] = useInvoiceDraftStore.getState().items;
    expect(saved).toEqual(expect.objectContaining({ itemName: 'Saffron', quantity: 3, unit: 'oz', unitPrice: 12.5 }));
    // Unit is a label only — no conversion: 3 × 12.5.
    expect(calculateLineTotal(toLineCalcInput(saved), 'quantity').subtotal).toBe(37.5);
    expect(describeLineMeasurement('quantity', saved)).toBe('3 oz');

    const unitColumn = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'quantity', customFieldKeys: [] })).find(
      (column) => column.key === 'unit',
    );
    expect(unitColumn?.render(saved as never, 'USD')).toBe('oz');
  });
});

import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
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

async function renderLine(invoiceTypeId: InvoiceTypeId, customFieldKeys: FieldKey[] = []) {
  const repository = new InMemoryBusinessRepository();
  if (customFieldKeys.length > 0) await repository.saveInvoiceTypeSelection({ invoiceTypeId, customFieldKeys });
  mockInvoiceTypeStore = createInvoiceTypeStore(repository);
  await mockInvoiceTypeStore.getState().load();
  useInvoiceDraftStore.getState().reset();
  useInvoiceDraftStore.getState().startCreate({ invoiceTypeId });
  const view = await render(
    <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
  );
  await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
  return view;
}

/** Non-submitting checks only; the save is in EditInvoiceLineScreen.decimalPrecisionSave.test.tsx. */
describe('two decimals at most, never rounded (TC-INV-024)', () => {
  it.each([
    ['general', ['field-quantity']],
    ['quantity', ['field-quantity']],
    ['weight', ['field-weight']],
    ['length', ['field-length']],
    ['area', ['field-length', 'field-width']],
    ['volume', ['field-length', 'field-width', 'field-height']],
    ['time', ['field-quantity']],
    ['service', ['field-quantity']],
    ['custom', ['field-quantity', 'field-weight', 'field-length', 'field-width', 'field-height', 'field-taxPercent', 'field-discountPercent']],
  ] as [InvoiceTypeId, string[]][])('%s: every number input keeps 2 decimals, typed or pasted', async (method, measurementInputs) => {
    const view = await renderLine(
      method,
      method === 'custom' ? ['quantity', 'weight', 'length', 'width', 'height', 'discount', 'tax'] : [],
    );
    const optional = ['field-taxPercent', 'field-discountPercent'].filter((id) => view.queryByTestId(id));
    for (const testID of new Set([...measurementInputs, ...optional, 'field-unitPrice'])) {
      await fireEvent.changeText(view.getByTestId(testID), '7.899');
      await waitFor(() => expect(view.getByTestId(testID).props.value).toBe('7.89'));
      await fireEvent.changeText(view.getByTestId(testID), '7.895');
      expect(view.getByTestId(testID).props.value).toBe('7.89');
    }
    await fireEvent.press(view.getByTestId('field-priceMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalPrice')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-totalPrice'), '10.999');
    await waitFor(() => expect(view.getByTestId('field-totalPrice').props.value).toBe('10.99'));
  });

  it('Area: 3.5 × 2.25 shows the exact 7.875, also after switching to Enter Total, and keeps the $78.75 price', async () => {
    const view = await renderLine('area');
    await fireEvent.changeText(view.getByTestId('field-length'), '3.5');
    await fireEvent.changeText(view.getByTestId('field-width'), '2.25');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    await waitFor(() => expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$78.75'));
    expect(view.getByTestId('measurement-calculated')).toHaveTextContent('Calculated area: 7.875 m²');

    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement').props.value).toBe('7.875'));
    expect(view.getByTestId('invoice-line-preview-quantity')).toHaveTextContent(/^7\.875 m²$/);
    expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$78.75');

    // A digit typed into its decimals is ignored, so it isn't an edit: the exact total is still priced.
    await fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '7.8755');
    expect(view.getByTestId('field-totalMeasurement').props.value).toBe('7.875');
    expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$78.75');

    // Once edited, the typed total is what's priced.
    await fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '7.8');
    await waitFor(() => expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$78.00'));
    await fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '7.87');
    await waitFor(() => expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$78.70'));
  });

  it('Volume: 1.15 × 1.15 × 1.15 shows the exact 1.520875 and keeps its price', async () => {
    const view = await renderLine('volume');
    for (const key of ['length', 'width', 'height']) {
      await fireEvent.changeText(view.getByTestId(`field-${key}`), '1.15');
    }
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '1000');
    await waitFor(() => expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$1,520.88'));
    expect(view.getByTestId('measurement-calculated')).toHaveTextContent('Calculated volume: 1.520875 m³');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement').props.value).toBe('1.520875'));
    expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent('$1,520.88');
  });
});

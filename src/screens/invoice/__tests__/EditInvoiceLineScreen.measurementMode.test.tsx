import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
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

async function renderLine(invoiceTypeId: InvoiceTypeId) {
  mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
  useInvoiceDraftStore.getState().reset();
  useInvoiceDraftStore.getState().startCreate({ invoiceTypeId });
  const view = await render(
    <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
  );
  await waitFor(() => expect(view.getByTestId('field-itemName')).toBeTruthy());
  return view;
}

/** Non-submitting checks only — the submitting one lives in its own file (see the codebase-wide note on react-hook-form's async resolver). */
describe('EditInvoiceLineScreen measurement tabs', () => {
  it('starts on Calculate with the method’s own inputs, and shows the calculated area', async () => {
    const view = await renderLine('area');
    expect(view.getByTestId('field-measurementMode-calculate').props.accessibilityState.selected).toBe(true);
    expect(view.getByTestId('field-length')).toBeTruthy();
    expect(view.getByTestId('field-width')).toBeTruthy();
    expect(view.queryByTestId('field-totalMeasurement')).toBeNull();

    await fireEvent.changeText(view.getByTestId('field-length'), '12');
    await fireEvent.changeText(view.getByTestId('field-width'), '12');
    await waitFor(() => expect(view.getByTestId('measurement-calculated')).toHaveTextContent('Calculated area: 144 m²'));
    expect(view.getByTestId('invoice-line-preview-quantity')).toHaveTextContent('12 m × 12 m = 144 m²');
  });

  it('Enter Total replaces the dimensions with one prefilled total, priced the same', async () => {
    const view = await renderLine('area');
    await fireEvent.changeText(view.getByTestId('field-length'), '12');
    await fireEvent.changeText(view.getByTestId('field-width'), '12');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    await waitFor(() => expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent(/1,440.00/));

    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement')).toBeTruthy());
    expect(view.getByTestId('field-totalMeasurement').props.value).toBe('144');
    expect(view.queryByTestId('field-length')).toBeNull();
    expect(view.queryByTestId('field-width')).toBeNull();
    expect(view.getByTestId('field-totalMeasurement').props.accessibilityLabel).toBe('Total Area, required');
    expect(view.getByTestId('invoice-line-preview-quantity')).toHaveTextContent(/^144 m²$/);
    expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent(/1,440.00/);
  });

  it('a directly entered total is never multiplied by the stale dimensions', async () => {
    const view = await renderLine('area');
    await fireEvent.changeText(view.getByTestId('field-length'), '99');
    await fireEvent.changeText(view.getByTestId('field-width'), '99');
    await fireEvent.changeText(view.getByTestId('field-unitPrice'), '10');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '144');

    await waitFor(() => expect(view.getByTestId('invoice-line-preview-subtotal')).toHaveTextContent(/1,440.00/));
    expect(view.getByTestId('invoice-line-total-preview')).not.toHaveTextContent(/98,010/);
  });

  it('switching back keeps the earlier dimensions — never ones derived from the total', async () => {
    const view = await renderLine('area');
    await fireEvent.changeText(view.getByTestId('field-length'), '12');
    await fireEvent.changeText(view.getByTestId('field-width'), '12');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '200');
    await fireEvent.press(view.getByTestId('field-measurementMode-calculate'));

    await waitFor(() => expect(view.getByTestId('field-length').props.value).toBe('12'));
    expect(view.getByTestId('field-width').props.value).toBe('12');
    expect(view.getByTestId('invoice-line-preview-quantity')).toHaveTextContent('12 m × 12 m = 144 m²');
  });

  it('does not prefill from an incomplete calculation', async () => {
    const view = await renderLine('volume');
    await fireEvent.changeText(view.getByTestId('field-length'), '2');
    await fireEvent.changeText(view.getByTestId('field-width'), '3');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement')).toBeTruthy());
    expect(view.getByTestId('field-totalMeasurement').props.value).toBe('');
    expect(view.getByTestId('field-totalMeasurement').props.accessibilityLabel).toBe('Total Volume, required');
  });

  it('a calculated area above the typed maximum is shown, but starts Enter Total empty instead of on an older total (P3-09)', async () => {
    const view = await renderLine('area');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-totalMeasurement'), '5');
    await fireEvent.press(view.getByTestId('field-measurementMode-calculate'));
    await waitFor(() => expect(view.getByTestId('field-length')).toBeTruthy());
    await fireEvent.changeText(view.getByTestId('field-length'), '20000');
    await fireEvent.changeText(view.getByTestId('field-width'), '10000');
    await waitFor(() => expect(view.getByTestId('measurement-calculated')).toHaveTextContent('Calculated area: 200,000,000 m²'));

    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalMeasurement').props.value).toBe(''));
  });

  it.each([
    ['weight', 'field-weight', 'Total Weight, required'],
    ['length', 'field-length', 'Total Length, required'],
    ['time', 'field-quantity', 'Total Duration, required'],
    ['general', 'field-quantity', 'Total Quantity, required'],
    ['service', 'field-quantity', 'Total Quantity, required'],
  ] as const)('%s reuses its single input under a "Total …" label', async (method, inputTestId, totalLabel) => {
    const view = await renderLine(method);
    await fireEvent.changeText(view.getByTestId(inputTestId), '7');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await waitFor(() => expect(view.getByTestId(inputTestId).props.accessibilityLabel).toBe(totalLabel));
    expect(view.getByTestId(inputTestId).props.value).toBe('7');
    expect(view.queryByTestId('field-totalMeasurement')).toBeNull();
  });

  it('shows the time unit next to the duration (it was previously never rendered for Time lines)', async () => {
    const view = await renderLine('time');
    expect(view.getByTestId('field-timeUnit')).toBeTruthy();
  });

  it('the two tab rows are independent', async () => {
    const view = await renderLine('area');
    await fireEvent.press(view.getByTestId('field-measurementMode-total'));
    await fireEvent.press(view.getByTestId('field-priceMode-total'));
    await waitFor(() => expect(view.getByTestId('field-totalPrice')).toBeTruthy());
    expect(view.getByTestId('field-measurementMode-total').props.accessibilityState.selected).toBe(true);
    expect(view.getByTestId('field-totalMeasurement')).toBeTruthy();
  });
});

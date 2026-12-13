import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { INVOICE_TYPE_IDS, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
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

/** Quantity is a plain number input (no +/- stepper) with a "0" placeholder, in every method, price mode and measurement mode. */
describe('EditInvoiceLineScreen quantity input', () => {
  it('covers all 9 pricing methods', () => {
    expect(INVOICE_TYPE_IDS).toHaveLength(9);
  });

  const combos = INVOICE_TYPE_IDS.flatMap((id) =>
    (['unit', 'total'] as const).flatMap((priceMode) =>
      (['calculate', 'total'] as const).map((measurementMode) => [id, priceMode, measurementMode] as const),
    ),
  );

  it.each(combos)('%s / price %s / measurement %s', async (invoiceTypeId, priceMode, measurementMode) => {
    const view = await renderLine(invoiceTypeId);

    const priceToggle = view.queryByTestId(`field-priceMode-${priceMode}`);
    if (priceToggle) await fireEvent.press(priceToggle);
    const measurementToggle = view.queryByTestId(`field-measurementMode-${measurementMode}`);
    if (measurementToggle) await fireEvent.press(measurementToggle);

    expect(view.queryByLabelText('Increase quantity')).toBeNull();
    expect(view.queryByLabelText('Decrease quantity')).toBeNull();

    const quantity = view.queryByTestId('field-quantity');
    if (quantity) {
      expect(quantity.props.placeholder).toBe('0');
      expect(quantity.props.keyboardType).toBe('decimal-pad');
      expect(quantity.props.value).toBe('');
    }
  });

  it('the General and Quantity methods do show the quantity input', async () => {
    for (const id of ['general', 'quantity'] as const) {
      const view = await renderLine(id);
      expect(view.getByTestId('field-quantity').props.placeholder).toBe('0');
      view.unmount();
    }
  });
});

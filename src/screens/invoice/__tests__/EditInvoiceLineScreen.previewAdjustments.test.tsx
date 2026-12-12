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

async function renderNewLine() {
  mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
  useInvoiceDraftStore.getState().reset();
  useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });
  const view = await render(
    <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
  );
  await waitFor(() => expect(view.getByTestId('field-taxPercent')).toBeTruthy());
  return view;
}

/** Types `text` one character at a time, like a real keyboard. */
async function typeKeys(view: Awaited<ReturnType<typeof renderNewLine>>, testID: string, text: string) {
  for (const ch of text) {
    await fireEvent.changeText(view.getByTestId(testID), `${view.getByTestId(testID).props.value}${ch}`);
  }
}

describe('EditInvoiceLineScreen line total preview — discount and tax rows', () => {
  it('shows each percentage in its label and the amount on the right, decimals kept as typed', async () => {
    const view = await renderNewLine();
    await typeKeys(view, 'field-quantity', '2');
    await typeKeys(view, 'field-unitPrice', '100');
    await typeKeys(view, 'field-discountPercent', '5.25');
    await typeKeys(view, 'field-taxPercent', '10.34');

    expect(view.getByTestId('field-discountPercent').props.value).toBe('5.25');
    expect(view.getByTestId('field-taxPercent').props.value).toBe('10.34');
    // 200 − 5.25% = 10.50 off → 189.50; 10.34% of 189.50 = 19.59 tax.
    expect(view.getByTestId('invoice-line-preview-discount-label').props.children).toBe('Discount (5.25%)');
    expect(view.getByTestId('invoice-line-preview-discount')).toHaveTextContent('-$10.50');
    expect(view.getByTestId('invoice-line-preview-tax-label').props.children).toBe('Tax (10.34%)');
    expect(view.getByTestId('invoice-line-preview-tax')).toHaveTextContent('+$19.59');
  });

  it('keeps the "No tax" row when there is no tax', async () => {
    const view = await renderNewLine();
    await typeKeys(view, 'field-quantity', '1');
    await typeKeys(view, 'field-unitPrice', '100');
    expect(view.queryByTestId('invoice-line-preview-tax')).toBeNull();
    expect(view.getByText('No tax')).toBeTruthy();
  });
});

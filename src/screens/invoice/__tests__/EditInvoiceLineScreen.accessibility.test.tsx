import { render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { createInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { expectEveryInputNamed } from '@/lib/testing/expectEveryInputNamed';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { MIN_TOUCH_TARGET } from '@/theme/colors';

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

describe('EditInvoiceLineScreen input names (BUG-09)', () => {
  it('names every line-editor input, including required, price, quantity stepper and discount fields', async () => {
    mockInvoiceTypeStore = createInvoiceTypeStore(new InMemoryBusinessRepository());
    useInvoiceDraftStore.getState().reset();
    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId: 'general' });

    const view = await render(
      <EditInvoiceLineScreen navigation={navigation as never} route={{ params: { lineIndex: null } } as never} />,
    );
    await waitFor(() => expect(view.getByTestId('field-quantity')).toBeTruthy());

    const names = expectEveryInputNamed(view);
    expect(names).toEqual(expect.arrayContaining(['Item Name, required', 'Quantity, required', 'Unit Price, required']));
    expect(view.getByTestId('field-discountPercent').props.accessibilityLabel).toMatch(/percent$/);

    // Touch targets: discount chips and the quantity stepper meet the platform minimum.
    for (const preset of ['0', '5', '10']) {
      const chip = StyleSheet.flatten(view.getByLabelText(`${preset}% discount`).props.style);
      expect(chip.minHeight).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
      expect(chip.minWidth).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    }
    const stepper = view.getByLabelText('Increase quantity').props.style;
    expect(StyleSheet.flatten(typeof stepper === 'function' ? stepper({ pressed: false }) : stepper).height).toBe(MIN_TOUCH_TARGET);
  });
});

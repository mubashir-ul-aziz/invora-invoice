import { render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { CustomerListRow } from '@/components/customer/CustomerListRow';
import { InvoiceLineRow } from '@/components/invoice/InvoiceLineRow';

import { BottomActionBar } from '../BottomActionBar';

/**
 * BUG-18 — Jest can't measure real layout, so these lock in the layout
 * contract that keeps long content readable on narrow screens: full text is
 * rendered, wrapping is allowed, and money is never squeezed. Visual checks on
 * 360–390 dp devices and with large system text remain device tests.
 */
const LONG_NAME = 'Northern Highlands Regional Construction & Civil Engineering Consortium Limited (Scotland Branch)';

describe('long content on narrow screens (BUG-18)', () => {
  it('the bottom action bar shows the whole Save & Issue amount, wrapping to two lines in a min-height button', async () => {
    const label = 'Save & Issue Invoice ($1,049,999,998.99)';
    const view = await render(<BottomActionBar primary={{ label, onPress: jest.fn(), testID: 'save-invoice' }} />);

    const text = view.getByText(label);
    expect(text.props.numberOfLines).toBe(2);
    const button = StyleSheet.flatten(
      typeof view.getByTestId('save-invoice').props.style === 'function'
        ? view.getByTestId('save-invoice').props.style({ pressed: false })
        : view.getByTestId('save-invoice').props.style,
    );
    expect(button.minHeight).toBe(48);
    expect(button.height).toBeUndefined();
  });

  it('a customer row shows long names on two lines instead of cutting them to one', async () => {
    const view = await render(
      <CustomerListRow
        customer={{ id: 'c1', name: LONG_NAME, phone: null, email: 'accounts@example.com', website: null, address: null, notes: null, createdAt: '', updatedAt: '' }}
        onPress={jest.fn()}
      />,
    );
    expect(view.getByText(LONG_NAME).props.numberOfLines).toBe(2);
  });

  it('an invoice line wraps a long name and never squeezes its total', async () => {
    const view = await render(
      <InvoiceLineRow itemName={LONG_NAME} quantity={1} unit={null} unitPrice={9_999_999_999.99} lineTotal={9_999_999_999.99} />,
    );
    expect(view.getByText(LONG_NAME).props.numberOfLines).toBe(2);
    // The amount appears in the total and in the "… each" subtitle; the total is the one that must never shrink.
    const amounts = view.getAllByText(/9,999,999,999\.99/);
    const total = amounts.find((node) => !/each/.test(String(node.props.children)));
    expect(total).toBeDefined();
    expect(total!.props.numberOfLines).toBe(1);
    expect(StyleSheet.flatten(total!.props.style).flexShrink).toBe(0);
  });
});

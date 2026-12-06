import { render } from '@testing-library/react-native';
import React from 'react';

import { describeLineAdjustments, InvoiceLineRow } from '../InvoiceLineRow';

/** M-06 — a row shows its discount and tax, so "1 × $100.00 … $94.50" multiplies out. */
describe('InvoiceLineRow discount and tax (M-06)', () => {
  it('describes discount and tax, and nothing for a plain line', () => {
    expect(describeLineAdjustments(10, 5)).toBe('−10% · +5% tax');
    expect(describeLineAdjustments(12.5, null)).toBe('−12.5%');
    expect(describeLineAdjustments(null, 20)).toBe('+20% tax');
    expect(describeLineAdjustments(0, 0)).toBeNull();
    expect(describeLineAdjustments(undefined, undefined)).toBeNull();
  });

  it('adds them to the row subtitle', async () => {
    const view = await render(
      <InvoiceLineRow
        itemName="Widget"
        quantity={1}
        unit={null}
        unitPrice={100}
        lineTotal={94.5}
        discountPercent={10}
        taxPercent={5}
      />,
    );
    expect(view.getByText('1 × $100.00 · −10% · +5% tax')).toBeTruthy();
    expect(view.getByText('$94.50')).toBeTruthy();
  });

  it('keeps the plain subtitle when there is no discount or tax', async () => {
    const view = await render(<InvoiceLineRow itemName="Widget" quantity={2} unit={null} unitPrice={50} lineTotal={100} />);
    expect(view.getByText('2 × $50.00')).toBeTruthy();
  });
});

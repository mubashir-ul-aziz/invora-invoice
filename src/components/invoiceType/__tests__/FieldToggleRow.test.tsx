import { render } from '@testing-library/react-native';
import React from 'react';

import { FieldToggleRow } from '../FieldToggleRow';

const DESCRIPTION = 'Off keeps it saved but never offers it on an invoice.';

describe('FieldToggleRow description', () => {
  it('keeps the description to one line by default (Invoice Type builder)', async () => {
    const view = await render(<FieldToggleRow label="Show on invoices" description={DESCRIPTION} checked onToggle={jest.fn()} />);
    expect(view.getByText(DESCRIPTION).props.numberOfLines).toBe(1);
  });

  it('shows the whole description, wrapping, with wrapDescription', async () => {
    const view = await render(
      <FieldToggleRow label="Show on invoices" description={DESCRIPTION} wrapDescription checked onToggle={jest.fn()} />,
    );
    expect(view.getByText(DESCRIPTION).props.numberOfLines).toBeUndefined();
  });
});

import { render } from '@testing-library/react-native';
import React from 'react';

import { MAX_FONT_SCALE, Text, TextInput } from '../ScaledText';

describe('ScaledText (large system font sizes)', () => {
  it('caps how far Text grows with the phone font size', async () => {
    const view = await render(<Text>Total</Text>);
    expect(view.getByText('Total').props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE);
  });

  it('caps how far TextInput grows with the phone font size', async () => {
    const view = await render(<TextInput testID="price" value="12.50" />);
    expect(view.getByTestId('price').props.maxFontSizeMultiplier).toBe(MAX_FONT_SCALE);
  });

  it('lets a caller set its own cap', async () => {
    const view = await render(<Text maxFontSizeMultiplier={1.1}>Paid</Text>);
    expect(view.getByText('Paid').props.maxFontSizeMultiplier).toBe(1.1);
  });

  it('keeps every other prop, so layout rules like numberOfLines still apply', async () => {
    const view = await render(<Text numberOfLines={2}>Long customer name</Text>);
    expect(view.getByText('Long customer name').props.numberOfLines).toBe(2);
  });
});

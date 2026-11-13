import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { CurrencyField } from '../CurrencyField';

describe('CurrencyField (BUG-08)', () => {
  it('searches the supported list by name or code and returns the chosen code', async () => {
    const onChange = jest.fn();
    const view = await render(<CurrencyField label="Base Currency" value="USD" onChange={onChange} testID="field-currency" />);

    expect(view.getByText('USD — US Dollar')).toBeTruthy();
    await fireEvent.press(view.getByTestId('field-currency-trigger'));
    await fireEvent.changeText(view.getByTestId('field-currency-search'), 'pound');

    expect(view.getByTestId('field-currency-option-GBP')).toBeTruthy();
    expect(view.queryByTestId('field-currency-option-EUR')).toBeNull();

    await fireEvent.changeText(view.getByTestId('field-currency-search'), 'eur');
    await fireEvent.press(view.getByTestId('field-currency-option-EUR'));
    expect(onChange).toHaveBeenCalledWith('EUR');
  });

  it('shows "No matches" for a search with no results', async () => {
    const view = await render(<CurrencyField label="Currency" value="USD" onChange={jest.fn()} testID="field-currency" />);
    await fireEvent.press(view.getByTestId('field-currency-trigger'));
    await fireEvent.changeText(view.getByTestId('field-currency-search'), 'zzzz');
    expect(view.getByText('No matches')).toBeTruthy();
  });

  it('shows an existing invalid value as-is, flagged, with the validation error', async () => {
    const view = await render(
      <CurrencyField
        label="Base Currency"
        value="POU"
        onChange={jest.fn()}
        error="Choose a currency from the list."
        testID="field-currency"
      />,
    );
    expect(view.getByText('POU — not a recognised currency')).toBeTruthy();
    expect(view.getByTestId('field-currency-error').props.children).toBe('Choose a currency from the list.');
  });
});

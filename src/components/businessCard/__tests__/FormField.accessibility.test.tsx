import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { DropdownPicker } from '@/components/business/DropdownPicker';
import { DateField } from '@/components/shared/DateField';

import { accessibleFieldName, FormField } from '../FormField';

/** BUG-09 — every input announces a meaningful name, its required/error/disabled state, and isn't read twice. */
describe('FormField accessibility (BUG-09)', () => {
  it('names the input from its visible label and turns "*" into "required"', async () => {
    const view = await render(<FormField label="Quantity *" value="" onChangeText={jest.fn()} testID="field-quantity" />);
    expect(view.getByLabelText('Quantity, required')).toBe(view.getByTestId('field-quantity'));
    expect(accessibleFieldName('Item Name')).toBe('Item Name');
  });

  it('reads the visible label only once (the label text is hidden; the input carries the name)', async () => {
    const view = await render(<FormField label="Business Name" value="" onChangeText={jest.fn()} testID="field-name" />);
    expect(view.queryByText('Business Name')).toBeNull();
    expect(view.getByText('Business Name', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByLabelText('Business Name')).toBeTruthy();
  });

  it('exposes a validation error as the hint and announces it when it appears', async () => {
    const view = await render(
      <FormField label="Amount *" value="" onChangeText={jest.fn()} error="Enter an amount greater than 0." testID="field-amount" />,
    );
    const input = view.getByTestId('field-amount');
    expect(input.props.accessibilityHint).toBe('Enter an amount greater than 0.');
    expect(view.getByTestId('field-amount-error').props.accessibilityLiveRegion).toBe('polite');
  });

  it('reports a non-editable field as disabled', async () => {
    const view = await render(<FormField label="Invoice number" value="INV-1" editable={false} testID="field-number" />);
    expect(view.getByTestId('field-number').props.accessibilityState).toEqual({ disabled: true });
  });

  it('uses an explicit name when a wrapper draws its own label and passes label=""', async () => {
    const view = await render(
      <FormField label="" accessibilityLabel="Unit Price, required" value="" onChangeText={jest.fn()} testID="field-unitPrice" />,
    );
    expect(view.getByTestId('field-unitPrice').props.accessibilityLabel).toBe('Unit Price, required');
  });
});

describe('DateField and DropdownPicker accessibility (BUG-09)', () => {
  it('a date field announces its name, required state, current value and error', async () => {
    const view = await render(
      <DateField
        label="Payment Date *"
        value=""
        onChange={jest.fn()}
        error="Enter a valid date (YYYY-MM-DD)."
        testID="field-paymentDate"
      />,
    );
    const trigger = view.getByTestId('field-paymentDate');
    expect(trigger.props.accessibilityLabel).toBe('Payment Date, required, not set');
    expect(trigger.props.accessibilityHint).toBe('Enter a valid date (YYYY-MM-DD).');
  });

  it('a dropdown announces its selected option, and its search box is named', async () => {
    const view = await render(
      <DropdownPicker
        label="Pricing Method *"
        options={[{ value: 'general', label: 'General' }]}
        value="general"
        onChange={jest.fn()}
        searchPlaceholder="Search methods"
        testID="field-method"
      />,
    );
    expect(view.getByTestId('field-method-trigger').props.accessibilityLabel).toBe('Pricing Method, required, General');
    await fireEvent.press(view.getByTestId('field-method-trigger'));
    expect(view.getByTestId('field-method-search').props.accessibilityLabel).toBe('Search methods');
  });
});

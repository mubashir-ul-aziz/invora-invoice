import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { View } from 'react-native';

import { invoiceDetailsFormSchema } from '@/domain/invoice/validation';

import { DateField } from '../DateField';

describe('DateField Clear (M-17)', () => {
  it('a clearable field with a date shows Clear, which empties it; other fields have no Clear', async () => {
    const onDue = jest.fn();
    const view = await render(
      <View>
        <DateField label="Due date" value="2026-12-20" onChange={onDue} clearable maximumDate={null} testID="due" />
        <DateField label="Empty due date" value="" onChange={jest.fn()} clearable testID="empty" />
        <DateField label="Invoice date *" value="2026-12-01" onChange={jest.fn()} testID="issue" />
      </View>,
    );
    fireEvent.press(view.getByTestId('due-clear'));
    expect(onDue).toHaveBeenCalledWith('');
    expect(view.queryByTestId('empty-clear')).toBeNull();
    expect(view.queryByTestId('issue-clear')).toBeNull();
  });

  it('a cleared due date is valid, and a due date before the invoice date (not today) is the only one refused', () => {
    const values = { issueDate: '2026-01-10', dueDate: '', notes: '', terms: '' };
    expect(invoiceDetailsFormSchema.safeParse(values).success).toBe(true);
    // A back-dated invoice can have a due date in the past, as long as it's on/after the invoice date.
    expect(invoiceDetailsFormSchema.safeParse({ ...values, dueDate: '2026-01-25' }).success).toBe(true);
    expect(invoiceDetailsFormSchema.safeParse({ ...values, dueDate: '2026-01-09' }).success).toBe(false);
  });
});

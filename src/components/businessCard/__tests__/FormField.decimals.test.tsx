import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { View } from 'react-native';

import { FormField } from '../FormField';

describe('FormField decimal input (M-09)', () => {
  it('ignores a typed third decimal digit on a decimal-pad field, and leaves other fields alone', async () => {
    const onPrice = jest.fn();
    const onRef = jest.fn();
    const view = await render(
      <View>
        <FormField label="Price" value="1.23" onChangeText={onPrice} keyboardType="decimal-pad" testID="price" />
        <FormField label="Ref" value="1.23" onChangeText={onRef} testID="ref" />
      </View>,
    );
    fireEvent.changeText(view.getByTestId('price'), '1.234');
    expect(onPrice).toHaveBeenLastCalledWith('1.23');
    fireEvent.changeText(view.getByTestId('price'), '1.2');
    expect(onPrice).toHaveBeenLastCalledWith('1.2');
    fireEvent.changeText(view.getByTestId('ref'), '1.234');
    expect(onRef).toHaveBeenLastCalledWith('1.234');
  });
});

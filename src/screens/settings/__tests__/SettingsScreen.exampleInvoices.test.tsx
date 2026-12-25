import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { SettingsScreen } from '../SettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** Own file — see the note in `SettingsScreen.test.tsx`. */
describe('SettingsScreen Example invoices row', () => {
  it('opens the example invoices', async () => {
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    await fireEvent.press(view.getByTestId('settings-row-example-invoices'));
    expect(navigation.navigate).toHaveBeenCalledWith('ExampleInvoices');
  });
});

import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { SettingsScreen } from '../SettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** Own file — see the note in `SettingsScreen.test.tsx`. */
describe('SettingsScreen Refer & Earn row', () => {
  it('routes Refer & Earn to its own screen', async () => {
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);

    await fireEvent.press(view.getByTestId('settings-row-refer-earn'));
    expect(navigation.navigate).toHaveBeenCalledWith('ReferEarn');
  });
});

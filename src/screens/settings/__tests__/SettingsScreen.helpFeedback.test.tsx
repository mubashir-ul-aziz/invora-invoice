import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { SettingsScreen } from '../SettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** Own file — see the note in `SettingsScreen.test.tsx`. */
describe('SettingsScreen Help & Feedback row', () => {
  it('opens the Help & Support popup instead of navigating', async () => {
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    expect(view.queryByText('Help & Support')).toBeNull();
    await fireEvent.press(view.getByTestId('settings-row-help-feedback'));
    expect(view.getByText('Help & Support')).toBeTruthy();
    expect(navigation.navigate).not.toHaveBeenCalledWith('HelpFeedback');
  });
});

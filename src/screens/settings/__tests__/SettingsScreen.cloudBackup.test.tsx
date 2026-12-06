import { render, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { SettingsScreen } from '../SettingsScreen';

// The feature is hidden behind a release flag (M-20); these tests cover it as it works when switched on.
jest.mock('@/config/releaseFlags', () => ({ SHOW_CLOUD_BACKUP_AND_STORAGE_UPGRADES: true }));

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
}

/** Own file — see the note in `SettingsScreen.test.tsx`. Phase 12: Cloud Backup is a second, independent row alongside Backup & Restore. */
describe('SettingsScreen Cloud Backup row', () => {
  it('navigates to the Cloud Backup screen', async () => {
    const view = await renderScreen();

    fireEvent.press(view.getByTestId('settings-row-cloud-backup'));

    expect(navigation.navigate).toHaveBeenCalledWith('CloudBackup');
  });
});

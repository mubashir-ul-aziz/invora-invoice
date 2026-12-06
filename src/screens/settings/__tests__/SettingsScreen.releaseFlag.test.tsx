import { render } from '@testing-library/react-native';
import React from 'react';

import { SHOW_CLOUD_BACKUP_AND_STORAGE_UPGRADES } from '@/config/releaseFlags';

import { SettingsScreen } from '../SettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** M-20 — the unreleased cloud backup row ("Coming soon") is hidden by the release flag, which ships off. */
describe('SettingsScreen unreleased purchase UI (M-20)', () => {
  it('ships with the flag off and shows no Cloud backup row', async () => {
    expect(SHOW_CLOUD_BACKUP_AND_STORAGE_UPGRADES).toBe(false);
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    expect(view.getByTestId('settings-row-backup')).toBeTruthy();
    expect(view.queryByTestId('settings-row-cloud-backup')).toBeNull();
    expect(view.queryByText('Coming soon')).toBeNull();
  });
});

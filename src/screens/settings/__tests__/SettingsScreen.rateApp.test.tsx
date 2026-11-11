import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { toast } from '@/state/toastStore';

const mockOpenStoreListing = jest.fn();
jest.mock('@/data/container', () => ({
  ...jest.requireActual('@/data/container'),
  getReviewService: () => ({ openStoreListing: mockOpenStoreListing }),
}));

import { SettingsScreen } from '../SettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** Own file — see the note in `SettingsScreen.test.tsx`. */
describe('SettingsScreen Rate Metriqo row', () => {
  beforeEach(() => jest.clearAllMocks());

  it('opens the Google Play listing', async () => {
    mockOpenStoreListing.mockResolvedValue(true);
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    await fireEvent.press(view.getByTestId('settings-row-rate-app'));
    expect(mockOpenStoreListing).toHaveBeenCalledTimes(1);
  });

  it('explains when Google Play cannot be opened', async () => {
    mockOpenStoreListing.mockResolvedValue(false);
    const error = jest.spyOn(toast, 'error');
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    await fireEvent.press(view.getByTestId('settings-row-rate-app'));
    await waitFor(() => expect(error).toHaveBeenCalledTimes(1));
  });
});

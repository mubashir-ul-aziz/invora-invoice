import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Linking } from 'react-native';

import { toast } from '@/state/toastStore';

/** Simulates a build with `EXPO_PUBLIC_LEGAL_URL` set (the real module reads it once, at import). */
let mockConfiguredUrl: string | null = null;
jest.mock('@/components/account/legalLink', () => {
  const actual = jest.requireActual('@/components/account/legalLink');
  return {
    ...actual,
    openLegalPage: (url?: string | null, openUrl?: (u: string) => Promise<unknown>) =>
      actual.openLegalPage(url === undefined ? mockConfiguredUrl : url, openUrl),
  };
});

import { AccountScreen } from '../AccountScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

describe('AccountScreen — Privacy & Legal (H-05)', () => {
  beforeEach(() => {
    jest.spyOn(toast, 'show');
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    (Linking.openURL as jest.Mock).mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('opens the configured legal page in the browser', async () => {
    mockConfiguredUrl = 'https://metriqo.example/legal';
    const view = await render(<AccountScreen navigation={navigation as never} route={{} as never} />);

    await act(async () => {
      fireEvent.press(view.getByTestId('action-privacy-legal'));
    });

    expect(Linking.openURL).toHaveBeenCalledWith('https://metriqo.example/legal');
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('shows "Link not available yet" (and opens nothing) while no URL is configured', async () => {
    mockConfiguredUrl = null;
    const view = await render(<AccountScreen navigation={navigation as never} route={{} as never} />);
    expect(view.getByText('Privacy & Legal')).toBeTruthy();

    await act(async () => {
      fireEvent.press(view.getByTestId('action-privacy-legal'));
    });

    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(toast.show).toHaveBeenCalledWith('info', 'Link not available yet');
  });
});

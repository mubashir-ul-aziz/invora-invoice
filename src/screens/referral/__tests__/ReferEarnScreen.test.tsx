import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Share } from 'react-native';

import * as linking from '@/lib/linking';
import { toast } from '@/state/toastStore';

import { ReferEarnScreen } from '../ReferEarnScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen(links = {}) {
  return render(<ReferEarnScreen navigation={navigation as never} route={{} as never} links={links} />);
}

describe('ReferEarnScreen', () => {
  beforeEach(() => jest.restoreAllMocks());

  it('shows the offer, steps and verification note without any fake balances', async () => {
    const view = await renderScreen();
    expect(view.getByText('Invite 2 Businesses, Get 50% OFF!')).toBeTruthy();
    expect(view.getByText('$20')).toBeTruthy();
    expect(view.getByText('$10')).toBeTruthy();
    expect(view.getByText('Share Metriqo with another business owner.')).toBeTruthy();
    expect(view.getByTestId('refer-earn-verification-note')).toBeTruthy();
    expect(view.queryByText(/balance|your points/i)).toBeNull();
  });

  it('opens the native share sheet with the Play Store link', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    const view = await renderScreen({ playStoreUrl: 'https://play.google.com/store/apps/details?id=com.metriqo.invoice' });
    await fireEvent.press(view.getByTestId('refer-earn-share'));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0]).toEqual({
      message: expect.stringContaining('https://play.google.com/store/apps/details?id=com.metriqo.invoice'),
    });
  });

  it('opens the configured referral and reward claim forms', async () => {
    const open = jest.spyOn(linking, 'openWebsite').mockResolvedValue(true);
    const view = await renderScreen({
      referralFormUrl: 'https://forms.gle/referral',
      rewardClaimFormUrl: 'https://forms.gle/claim',
    });
    await fireEvent.press(view.getByTestId('refer-earn-submit-referral'));
    await fireEvent.press(view.getByTestId('refer-earn-claim-reward'));
    expect(open).toHaveBeenNthCalledWith(1, 'https://forms.gle/referral');
    expect(open).toHaveBeenNthCalledWith(2, 'https://forms.gle/claim');
  });

  it('explains when a form is not configured instead of opening a link', async () => {
    const open = jest.spyOn(linking, 'openWebsite').mockResolvedValue(true);
    const info = jest.spyOn(toast, 'info');
    const view = await renderScreen({});
    await fireEvent.press(view.getByTestId('refer-earn-submit-referral'));
    await fireEvent.press(view.getByTestId('refer-earn-claim-reward'));
    expect(open).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(2);
  });
});

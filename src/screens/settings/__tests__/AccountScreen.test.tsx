import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert, Linking } from 'react-native';

import * as feedback from '@/domain/feedback/feedback';
import { useAccountStore } from '@/state/accountStore';
import { useSubscriptionStore } from '@/state/subscriptionStore';
import { toast } from '@/state/toastStore';

import { AccountScreen } from '../AccountScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<AccountScreen navigation={navigation as never} route={{} as never} />);
}

const initialAccountState = useAccountStore.getState();
const initialSubscriptionState = useSubscriptionStore.getState();

describe('AccountScreen', () => {
  beforeEach(() => {
    jest.spyOn(toast, 'show');
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {
      useAccountStore.setState(initialAccountState, true);
    });
  });

  it('shows the Account and Subscription cards', async () => {
    const view = await renderScreen();

    expect(view.getByText('Account')).toBeTruthy();
    expect(view.getByText('Subscription')).toBeTruthy();
  });

  it('signed out (guest): offers Sign In with Google and no Sign Out', async () => {
    const view = await renderScreen();

    expect(view.getByTestId('action-sign-in')).toBeTruthy();
    expect(view.getByTestId('account-signed-out-text').props.children).toMatch(/works without an account/);
    expect(view.queryByTestId('action-logout')).toBeNull();
  });

  it('signed out after an account was used: explains the data is read-only', async () => {
    useAccountStore.setState({ resolved: true, signedIn: false, readOnly: true, profile: null });
    const view = await renderScreen();

    expect(view.getByTestId('account-signed-out-text').props.children).toMatch(/read-only/);
    expect(view.getByTestId('action-sign-in')).toBeTruthy();
  });

  it('signed in: shows the Google name and email and a Sign Out that asks for confirmation first', async () => {
    useAccountStore.setState({
      resolved: true,
      signedIn: true,
      readOnly: false,
      profile: { name: 'Business Owner', email: 'owner@example.com' },
    });
    const view = await renderScreen();

    expect(view.getByTestId('account-name').props.children).toBe('Business Owner');
    expect(view.getByTestId('account-email').props.children).toBe('owner@example.com');
    expect(view.queryByTestId('action-sign-in')).toBeNull();

    fireEvent.press(view.getByTestId('action-logout'));

    expect(Alert.alert).toHaveBeenCalledWith('Sign out?', expect.stringContaining('Nothing is deleted'), expect.any(Array));
  });

  it('signed out after an account was used: names the owner account that can sign back in', async () => {
    useAccountStore.setState({ resolved: true, signedIn: false, readOnly: true, profile: null, ownerEmailHint: 'o••••@example.com' });
    const view = await renderScreen();

    expect(view.getByTestId('account-signed-out-text').props.children).toMatch(/sign in again with o••••@example\.com/);
  });
});

describe('AccountScreen — Delete Account', () => {
  const signedInAccount = {
    resolved: true,
    signedIn: true,
    readOnly: false,
    profile: { name: 'Business Owner', email: 'owner@example.com' },
  };

  beforeEach(() => {
    jest.spyOn(toast, 'show').mockImplementation(() => undefined);
    jest.spyOn(feedback, 'getSupportEmail').mockReturnValue('help@example.com');
    jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {
      useAccountStore.setState(initialAccountState, true);
      useSubscriptionStore.setState(initialSubscriptionState, true);
    });
  });

  it.each([
    ['a guest', {}],
    ['a signed-in user', signedInAccount],
  ])('the action is shown to %s', async (_label, state) => {
    useAccountStore.setState(state);
    const view = await renderScreen();

    expect(view.getByTestId('action-delete-account')).toBeTruthy();
    expect(view.queryByTestId('delete-account-modal')).toBeNull();
  });

  it('opens the explanation first; Cancel closes it with no email and no change to the account or plan', async () => {
    useAccountStore.setState(signedInAccount);
    const view = await renderScreen();
    const accountBefore = useAccountStore.getState();
    const subscriptionBefore = useSubscriptionStore.getState();

    await act(async () => {
      fireEvent.press(view.getByTestId('action-delete-account'));
    });
    expect(view.getByTestId('delete-account-modal')).toBeTruthy();
    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-cancel'));
    });

    await waitFor(() => expect(view.queryByTestId('delete-account-request')).toBeNull());
    expect(Linking.openURL).not.toHaveBeenCalled();
    expect(useAccountStore.getState()).toBe(accountBefore);
    expect(useSubscriptionStore.getState()).toBe(subscriptionBefore);
  });

  it('Request Account Deletion drafts the email to the Help & Support address and deletes, signs out and cancels nothing', async () => {
    useAccountStore.setState(signedInAccount);
    const signOut = jest.spyOn(useAccountStore.getState(), 'signOut');
    const view = await renderScreen();
    const subscriptionBefore = useSubscriptionStore.getState();

    await act(async () => {
      fireEvent.press(view.getByTestId('action-delete-account'));
    });
    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-request'));
    });

    const url = new URL((Linking.openURL as jest.Mock).mock.calls[0][0]);
    expect(url.pathname).toBe('help@example.com');
    expect(url.searchParams.get('subject')).toBe('Metriqo Account Deletion Request');
    expect(url.searchParams.get('body')).toContain('Google account: owner@example.com');
    // Still signed in, same plan state: the request only opened an email.
    expect(signOut).not.toHaveBeenCalled();
    expect(useAccountStore.getState()).toMatchObject({ signedIn: true, profile: signedInAccount.profile });
    expect(useSubscriptionStore.getState()).toBe(subscriptionBefore);
    expect(toast.show).toHaveBeenCalledWith('info', expect.objectContaining({ title: 'Send the email to finish' }));
  });
});

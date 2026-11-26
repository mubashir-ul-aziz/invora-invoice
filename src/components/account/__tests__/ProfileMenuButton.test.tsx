import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Alert } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useAccountStore } from '@/state/accountStore';
import { toast } from '@/state/toastStore';

import { ProfileMenuButton } from '../ProfileMenuButton';

const initialState = useAccountStore.getState();

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, left: 0, right: 0, bottom: 0 } };
const renderMenu = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ProfileMenuButton />
    </SafeAreaProvider>,
  );

describe('ProfileMenuButton (header profile icon + dropdown)', () => {
  let signIn: jest.Mock;
  let signOut: jest.Mock;

  beforeEach(() => {
    signIn = jest.fn(async () => ({ status: 'cancelled' }));
    signOut = jest.fn(async () => ({ status: 'not_signed_in' }));
    useAccountStore.setState({ ...initialState, resolved: true, signIn, signOut });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.spyOn(toast, 'show');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {
      useAccountStore.setState(initialState, true);
    });
  });

  it('signed out: the dropdown offers "Sign In with Google" and no Sign Out', async () => {
    const view = await renderMenu();

    await fireEvent.press(view.getByTestId('header-profile-button'));

    expect(view.getByTestId('profile-menu')).toBeTruthy();
    expect(view.getByText('Sign In with Google')).toBeTruthy();
    expect(view.getByTestId('profile-menu-status').props.children).toBe('Using Metriqo as a guest');
    expect(view.queryByTestId('profile-menu-sign-out')).toBeNull();
  });

  it('tapping "Sign In with Google" starts Google Sign-In', async () => {
    const view = await renderMenu();
    await fireEvent.press(view.getByTestId('header-profile-button'));

    await fireEvent.press(view.getByTestId('profile-menu-sign-in'));

    expect(signIn).toHaveBeenCalledTimes(1);
  });

  it('signed in: shows the Google name and email and "Sign Out", never the Sign-In button', async () => {
    useAccountStore.setState({ signedIn: true, profile: { name: 'Alice', email: 'alice@example.com' } });
    const view = await renderMenu();

    await fireEvent.press(view.getByTestId('header-profile-button'));

    expect(view.getByTestId('profile-menu-name').props.children).toBe('Alice');
    expect(view.getByTestId('profile-menu-email').props.children).toBe('alice@example.com');
    expect(view.getByTestId('profile-menu-sign-out')).toBeTruthy();
    expect(view.queryByTestId('profile-menu-sign-in')).toBeNull();
  });

  it('Sign Out asks for confirmation (nothing is deleted) before signing out', async () => {
    useAccountStore.setState({ signedIn: true, profile: { name: 'Alice', email: 'alice@example.com' } });
    const view = await renderMenu();
    await fireEvent.press(view.getByTestId('header-profile-button'));

    await fireEvent.press(view.getByTestId('profile-menu-sign-out'));

    expect(Alert.alert).toHaveBeenCalledWith('Sign out?', expect.stringContaining('Nothing is deleted'), expect.any(Array));
    expect(signOut).not.toHaveBeenCalled();
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[];
    await act(async () => {
      await buttons.find((b) => b.text === 'Sign Out')?.onPress?.();
    });
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('updates immediately when the account changes while the menu is open', async () => {
    const view = await renderMenu();
    await fireEvent.press(view.getByTestId('header-profile-button'));
    expect(view.getByTestId('profile-menu-sign-in')).toBeTruthy();

    await act(async () => {
      useAccountStore.setState({ signedIn: true, profile: { name: 'Alice', email: 'alice@example.com' } });
    });

    expect(view.queryByTestId('profile-menu-sign-in')).toBeNull();
    expect(view.getByTestId('profile-menu-email').props.children).toBe('alice@example.com');

    await act(async () => {
      useAccountStore.setState({ signedIn: false, readOnly: true, profile: null });
    });

    expect(view.getByTestId('profile-menu-sign-in')).toBeTruthy();
    expect(view.getByTestId('profile-menu-status').props.children).toMatch(/read-only/);
  });

  it('shows the signed-in initial on the header icon, and a read-only badge when signed out after use', async () => {
    useAccountStore.setState({ signedIn: true, profile: { name: 'alice', email: 'alice@example.com' } });
    const view = await renderMenu();
    expect(view.getByTestId('header-profile-avatar')).toBeTruthy();
    expect(view.queryByTestId('header-profile-readonly-badge')).toBeNull();

    await act(async () => {
      useAccountStore.setState({ signedIn: false, readOnly: true, profile: null });
    });
    expect(view.getByTestId('header-profile-readonly-badge')).toBeTruthy();
  });
});

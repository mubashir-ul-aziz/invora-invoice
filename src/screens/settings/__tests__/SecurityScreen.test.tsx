import { render, waitFor, fireEvent } from '@testing-library/react-native';
import React from 'react';

import { FakeBiometricService } from '@/data/security/FakeBiometricService';
import { InMemorySecurityRepository } from '@/data/security/InMemorySecurityRepository';
import { createTestPinService } from '@/data/security/testPinService';
import { createSecurityStore } from '@/state/securityStore';

let mockStore: ReturnType<typeof createSecurityStore>;

jest.mock('@/state/securityStore', () => {
  const actual = jest.requireActual('@/state/securityStore');
  return {
    ...actual,
    useSecurityStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockStore as any)(...args),
  };
});

import { SecurityScreen } from '../SecurityScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<SecurityScreen navigation={navigation as never} route={{} as never} />);
}

describe('SecurityScreen', () => {
  it('defaults both toggles off for a never-configured device', async () => {
    mockStore = createSecurityStore(new InMemorySecurityRepository(), new FakeBiometricService(), createTestPinService());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('toggle-app-lock')).toBeTruthy());
    expect(view.getByTestId('toggle-app-lock').props.accessibilityState.checked).toBe(false);
    expect(view.getByTestId('toggle-biometric-unlock').props.accessibilityState.checked).toBe(false);
  });

  it('disables Biometric Unlock with a hint when the device does not support it', async () => {
    const biometric = new FakeBiometricService();
    biometric.supported = false;
    mockStore = createSecurityStore(new InMemorySecurityRepository(), biometric, createTestPinService());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('toggle-biometric-unlock')).toBeTruthy());
    expect(view.getByTestId('toggle-biometric-unlock').props.accessibilityState.disabled).toBe(true);
    expect(view.getByText('Not supported on this device')).toBeTruthy();
  });

  async function enterPin(view: Awaited<ReturnType<typeof renderScreen>>, pin: string) {
    for (const digit of pin) {
      await fireEvent.press(view.getByTestId(`pin-key-${digit}`));
    }
  }

  async function openLockChoice(deviceSecurity: boolean) {
    const biometric = new FakeBiometricService();
    biometric.deviceSecurity = deviceSecurity;
    const repo = new InMemorySecurityRepository();
    mockStore = createSecurityStore(repo, biometric, createTestPinService());
    const view = await renderScreen();
    await waitFor(() => expect(view.getByTestId('toggle-app-lock')).toBeTruthy());
    await fireEvent.press(view.getByTestId('toggle-app-lock'));
    await waitFor(() => expect(view.getByTestId('lock-method-pin')).toBeTruthy());
    return { view, repo, biometric };
  }

  it('turns App Lock on with a PIN only after the same PIN is entered twice, and off with that PIN', async () => {
    const { view, repo } = await openLockChoice(false);
    expect(await repo.getSettings()).toBeNull();

    await fireEvent.press(view.getByTestId('lock-method-pin'));
    await enterPin(view, '1234');
    await enterPin(view, '1235');
    await waitFor(() => expect(view.getByText("The PINs didn't match. Start again.")).toBeTruthy());
    expect(await repo.getSettings()).toBeNull();

    await enterPin(view, '1234');
    await enterPin(view, '1234');
    await waitFor(() => expect(view.getByText('App Lock is on with your Metriqo PIN')).toBeTruthy());
    await waitFor(() => expect(view.queryByTestId('app-lock-dialog')).toBeNull());

    await fireEvent.press(view.getByTestId('toggle-app-lock'));
    await waitFor(() => expect(view.getByTestId('pin-check')).toBeTruthy());
    await expect(repo.getSettings()).resolves.toMatchObject({ appLockEnabled: true });
    await enterPin(view, '1234');
    await waitFor(() => expect(mockStore.getState().settings?.appLockEnabled).toBe(false));
  });

  it('disables phone security on a phone with no screen lock', async () => {
    const { view, biometric } = await openLockChoice(false);
    expect(view.getByTestId('lock-method-device').props.accessibilityState.disabled).toBe(true);
    expect(view.getByText('Not available: this phone has no screen lock')).toBeTruthy();
    expect(biometric.authenticateCalls).toEqual([]);
  });

  it('turns App Lock on with phone security only after that unlock works', async () => {
    const { view, repo, biometric } = await openLockChoice(true);
    biometric.nextAuthenticateResult = false;
    await fireEvent.press(view.getByTestId('lock-method-device'));
    await waitFor(() => expect(view.getByTestId('app-lock-dialog-error')).toBeTruthy());
    expect(await repo.getSettings()).toBeNull();

    biometric.nextAuthenticateResult = true;
    await fireEvent.press(view.getByTestId('lock-method-device'));
    await waitFor(() => expect(view.getByText('App Lock is on with your phone security')).toBeTruthy());
  });

  it('toggling Biometric Unlock saves immediately when App Lock uses phone security', async () => {
    const biometric = new FakeBiometricService();
    biometric.supported = true;
    const repo = new InMemorySecurityRepository();
    await repo.saveSettings({ appLockEnabled: true, biometricUnlockEnabled: false });
    mockStore = createSecurityStore(repo, biometric, createTestPinService());
    const view = await renderScreen();

    await waitFor(() => expect(view.getByTestId('toggle-biometric-unlock')).toBeTruthy());
    fireEvent.press(view.getByTestId('toggle-biometric-unlock'));

    await waitFor(() =>
      expect(mockStore.getState().settings?.biometricUnlockEnabled).toBe(true),
    );
  });
});

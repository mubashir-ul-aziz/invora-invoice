import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { AppState, Text } from 'react-native';

import { FakeBiometricService } from '@/data/security/FakeBiometricService';
import { InMemorySecurityRepository } from '@/data/security/InMemorySecurityRepository';
import { createTestPinService } from '@/data/security/testPinService';
import { createAppLockStore } from '@/state/appLockStore';
import { createSecurityStore } from '@/state/securityStore';

let mockAppLockStore: ReturnType<typeof createAppLockStore>;
let mockSecurityStore: ReturnType<typeof createSecurityStore>;

jest.mock('@/state/appLockStore', () => {
  const actual = jest.requireActual('@/state/appLockStore');
  return {
    ...actual,
    useAppLockStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockAppLockStore as any)(...args),
  };
});

jest.mock('@/state/securityStore', () => {
  const actual = jest.requireActual('@/state/securityStore');
  return {
    ...actual,
    useSecurityStore: (...args: unknown[]) =>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (mockSecurityStore as any)(...args),
  };
});

import { AppLockGate } from '../AppLockGate';

/** One render per file — matches the "overlapping act()" workaround this codebase already documents elsewhere (Phases 1–8). */
describe('AppLockGate', () => {
  it('renders children immediately when App Lock has never been turned on', async () => {
    const biometric = new FakeBiometricService();
    mockAppLockStore = createAppLockStore(biometric);
    mockSecurityStore = createSecurityStore(new InMemorySecurityRepository(), biometric, createTestPinService());

    const view = await render(
      <AppLockGate>
        <Text testID="protected-content">Protected</Text>
      </AppLockGate>,
    );

    await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
    expect(view.queryByTestId('app-lock-screen')).toBeNull();
  });

  it('shows the lock screen (with a working manual Unlock button) when App Lock is on', async () => {
    const biometric = new FakeBiometricService();
    biometric.supported = false;
    biometric.nextAuthenticateResult = true;
    const repo = new InMemorySecurityRepository();
    await repo.saveSettings({ appLockEnabled: true, biometricUnlockEnabled: false });
    mockAppLockStore = createAppLockStore(biometric);
    mockSecurityStore = createSecurityStore(repo, biometric, createTestPinService());

    const view = await render(
      <AppLockGate>
        <Text testID="protected-content">Protected</Text>
      </AppLockGate>,
    );

    await waitFor(() => expect(view.getByTestId('app-lock-screen')).toBeTruthy());
    expect(view.queryByTestId('protected-content')).toBeNull();
    // Biometric Unlock is off, so nothing auto-fires the OS prompt.
    expect(biometric.authenticateCalls).toEqual([]);

    fireEvent.press(view.getByTestId('app-lock-unlock'));

    await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
    expect(biometric.authenticateCalls).toEqual(['Unlock Metriqo']);
  });

  it('shows a retry screen instead of spinning forever when the settings cannot be read, and opens once a retry succeeds', async () => {
    const biometric = new FakeBiometricService();
    const repo = new InMemorySecurityRepository();
    const realGetSettings = repo.getSettings.bind(repo);
    const getSettings = jest
      .spyOn(repo, 'getSettings')
      .mockRejectedValueOnce(new Error('Sync operation timeout'))
      .mockImplementation(realGetSettings);
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockAppLockStore = createAppLockStore(biometric);
    mockSecurityStore = createSecurityStore(repo, biometric, createTestPinService());

    const view = await render(
      <AppLockGate>
        <Text testID="protected-content">Protected</Text>
      </AppLockGate>,
    );

    await waitFor(() => expect(view.getByTestId('app-lock-load-error')).toBeTruthy());
    expect(view.queryByTestId('app-lock-checking')).toBeNull();
    expect(view.queryByTestId('protected-content')).toBeNull();
    expect(consoleError).toHaveBeenCalledWith(
      '[AppLockGate] Could not load security settings:',
      'Sync operation timeout',
    );

    fireEvent.press(view.getByTestId('app-lock-retry'));

    await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
    expect(getSettings).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it('auto-attempts biometric authentication as soon as the lock screen appears when Biometric Unlock is on and supported', async () => {
    const biometric = new FakeBiometricService();
    biometric.supported = true;
    biometric.nextAuthenticateResult = true;
    const repo = new InMemorySecurityRepository();
    await repo.saveSettings({ appLockEnabled: true, biometricUnlockEnabled: true });
    mockAppLockStore = createAppLockStore(biometric);
    mockSecurityStore = createSecurityStore(repo, biometric, createTestPinService());

    const view = await render(
      <AppLockGate>
        <Text testID="protected-content">Protected</Text>
      </AppLockGate>,
    );

    await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
    expect(biometric.authenticateCalls).toEqual(['Unlock Metriqo']);
  });

  describe('with a lock method chosen', () => {
    async function setup(method: 'pin' | 'device') {
      const biometric = new FakeBiometricService();
      const repo = new InMemorySecurityRepository();
      const pinService = createTestPinService();
      if (method === 'pin') {
        await pinService.setPin('1234');
      }
      await repo.saveSettings({ appLockEnabled: true, biometricUnlockEnabled: false });
      mockAppLockStore = createAppLockStore(biometric);
      mockSecurityStore = createSecurityStore(repo, biometric, pinService);
      let onAppState: (state: string) => void = () => undefined;
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
        onAppState = listener as (state: string) => void;
        return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
      });
      AppState.currentState = 'active';
      return { biometric, repo, pinService, appState: (state: string) => act(async () => onAppState(state)) };
    }

    const renderGate = () =>
      render(
        <AppLockGate>
          <Text testID="protected-content">Protected</Text>
        </AppLockGate>,
      );

    async function enterPin(view: Awaited<ReturnType<typeof renderGate>>, pin: string) {
      for (const digit of pin) {
        await fireEvent.press(view.getByTestId(`pin-key-${digit}`));
      }
    }

    afterEach(() => jest.restoreAllMocks());

    it('asks for the Metriqo PIN: a wrong one stays locked, the right one opens the app', async () => {
      const { biometric } = await setup('pin');
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('pin-check')).toBeTruthy());

      await enterPin(view, '9999');
      await waitFor(() => expect(view.getByText('Wrong PIN. Try again.')).toBeTruthy());
      expect(view.queryByTestId('protected-content')).toBeNull();

      await enterPin(view, '1234');
      await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
      expect(biometric.authenticateCalls).toEqual([]);
    });

    it('blocks the pad after 5 wrong PINs', async () => {
      await setup('pin');
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('pin-check')).toBeTruthy());

      for (let i = 0; i < 5; i += 1) {
        await enterPin(view, '9999');
      }

      await waitFor(() => expect(view.getByText(/Too many wrong PINs/)).toBeTruthy());
      await enterPin(view, '1234');
      expect(view.queryByTestId('protected-content')).toBeNull();
    });

    it('a forgotten PIN is replaced after the phone unlock succeeds', async () => {
      const { biometric, pinService } = await setup('pin');
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('pin-forgot')).toBeTruthy());

      biometric.nextAuthenticateResult = false;
      await fireEvent.press(view.getByTestId('pin-forgot'));
      expect(view.queryByTestId('pin-setup')).toBeNull();

      biometric.nextAuthenticateResult = true;
      await fireEvent.press(view.getByTestId('pin-forgot'));
      await waitFor(() => expect(view.getByTestId('pin-setup')).toBeTruthy());
      await enterPin(view, '5678');
      await enterPin(view, '5678');

      await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
      await expect(pinService.verify('5678')).resolves.toEqual({ status: 'ok' });
    });

    it('closes the new-PIN step when the app is left', async () => {
      const { appState } = await setup('pin');
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('pin-forgot')).toBeTruthy());
      await fireEvent.press(view.getByTestId('pin-forgot'));
      await waitFor(() => expect(view.getByTestId('pin-setup')).toBeTruthy());

      await appState('background');
      await appState('active');

      expect(view.queryByTestId('pin-setup')).toBeNull();
      expect(view.getByTestId('pin-check')).toBeTruthy();
    });

    it('hides "Forgot PIN?" on a phone with no screen lock', async () => {
      const { biometric } = await setup('pin');
      biometric.deviceSecurity = false;
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('pin-check')).toBeTruthy());
      expect(view.queryByTestId('pin-forgot')).toBeNull();
    });

    it('lets the owner in when phone security was chosen but the phone has none any more (M-11)', async () => {
      const { biometric, repo } = await setup('device');
      biometric.deviceSecurity = false;
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('app-lock-no-device-security')).toBeTruthy());

      await fireEvent.press(view.getByTestId('app-lock-continue'));

      await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());
      await expect(repo.getSettings()).resolves.toMatchObject({ appLockEnabled: false });
    });

    it('locks again after the background, but not when the phone prompt itself caused it', async () => {
      const { biometric, appState } = await setup('device');
      const view = await renderGate();
      await waitFor(() => expect(view.getByTestId('app-lock-unlock')).toBeTruthy());

      biometric.prompting = true;
      await appState('background');
      biometric.prompting = false;
      await fireEvent.press(view.getByTestId('app-lock-unlock'));
      await appState('active');
      await waitFor(() => expect(view.getByTestId('protected-content')).toBeTruthy());

      await appState('background');
      await appState('active');
      await waitFor(() => expect(view.getByTestId('app-lock-screen')).toBeTruthy());
    });
  });
});

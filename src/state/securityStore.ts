import { create } from 'zustand';

import type { BiometricService } from '@/data/security/BiometricService';
import type { PinService } from '@/data/security/PinService';
import type { SecurityRepository } from '@/data/security/SecurityRepository';
import { getBiometricService, getPinService, getSecurityRepository } from '@/data/container';
import type { LockMethod, PinCheckResult } from '@/domain/security/pin';
import type { SecuritySettings, SecuritySettingsInput } from '@/domain/security/types';

export type SecurityStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

interface SecurityState {
  status: SecurityStatus;
  settings: SecuritySettings | null;
  /** What unlocks the app; null while App Lock is off. */
  lockMethod: LockMethod | null;
  /** Whether this device can offer biometric auth at all — drives whether the Biometric Unlock toggle is interactable. */
  biometricSupported: boolean;
  /** Whether the phone has a screen lock (PIN, pattern, password, fingerprint or face). Without one, phone security can't be used. */
  deviceSecurityAvailable: boolean;
  error: string | null;
  load: () => Promise<void>;
  save: (input: SecuritySettingsInput) => Promise<SecuritySettings>;
  /** Re-reads `deviceSecurityAvailable`: the user can add or remove the phone's screen lock at any time. */
  refreshDeviceSecurity: () => Promise<boolean>;
  /** Saves the PIN and turns App Lock on with it. Also used to replace a forgotten PIN. */
  enableWithPin: (pin: string) => Promise<void>;
  /** Turns App Lock on with the phone's own security, only after one successful unlock with it. Resolves false when that unlock fails. */
  enableWithDevice: () => Promise<boolean>;
  /** Turns App Lock off and deletes the PIN. */
  disableLock: () => Promise<void>;
  /** App Lock uses phone security but the phone has no screen lock any more: turns App Lock off. Re-checks first; resolves false if the phone does have one. */
  disableUnusableDeviceLock: () => Promise<boolean>;
  verifyPin: (pin: string) => Promise<PinCheckResult>;
  getPinWaitMs: () => Promise<number>;
  /** Proves who it is with the phone's own security, for a forgotten PIN. */
  authenticateWithDevice: (reason: string) => Promise<boolean>;
}

/**
 * Dependencies are resolved lazily (not at module-eval time) so tests can
 * swap the repository/service via `createSecurityStore` before anything
 * touches the database or a native module — same pattern as every other
 * store in this codebase. Backs both the Security settings screen and
 * `AppLockGate` (which reads `settings`/`biometricSupported` from this same
 * singleton rather than re-reading the repository itself).
 */
export function createSecurityStore(
  repository: SecurityRepository = getSecurityRepository(),
  biometricService: BiometricService = getBiometricService(),
  pinService: PinService = getPinService(),
) {
  return create<SecurityState>((set, get) => {
    const readLock = async () => {
      const [settings, hasPin] = await Promise.all([repository.getSettings(), pinService.hasPin()]);
      const lockMethod: LockMethod | null = settings?.appLockEnabled ? (hasPin ? 'pin' : 'device') : null;
      return { settings, lockMethod };
    };

    /** Runs a lock change, then shows what is really saved, also when the change failed half-way. */
    const changeLock = async (write: () => Promise<unknown>) => {
      set({ status: 'saving', error: null });
      try {
        await write();
        set({ ...(await readLock()), status: 'ready' });
      } catch (err) {
        const saved = await readLock().catch(() => null);
        set({ ...saved, status: 'ready' });
        throw err;
      }
    };

    const turnOff = () =>
      changeLock(async () => {
        // The lock goes off first: if the PIN delete then fails, the leftover PIN does nothing.
        await repository.saveSettings({
          appLockEnabled: false,
          biometricUnlockEnabled: get().settings?.biometricUnlockEnabled ?? false,
        });
        await pinService.removePin();
      });

    return {
      status: 'idle',
      settings: null,
      lockMethod: null,
      biometricSupported: false,
      deviceSecurityAvailable: false,
      error: null,

      load: async () => {
        set({ status: 'loading', error: null });
        try {
          const [lock, biometricSupported, deviceSecurityAvailable] = await Promise.all([
            readLock(),
            biometricService.isSupported(),
            biometricService.hasDeviceSecurity(),
          ]);
          set({ ...lock, biometricSupported, deviceSecurityAvailable, status: 'ready' });
        } catch (err) {
          set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
        }
      },

      save: async (input: SecuritySettingsInput) => {
        set({ status: 'saving', error: null });
        try {
          const settings = await repository.saveSettings(input);
          set({ settings, status: 'ready' });
          return settings;
        } catch (err) {
          set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
          throw err;
        }
      },

      refreshDeviceSecurity: async () => {
        const deviceSecurityAvailable = await biometricService.hasDeviceSecurity();
        set({ deviceSecurityAvailable });
        return deviceSecurityAvailable;
      },

      enableWithPin: (pin) =>
        changeLock(async () => {
          // The PIN is saved first, so App Lock is never on with a PIN that wasn't stored.
          await pinService.setPin(pin);
          await repository.saveSettings({ appLockEnabled: true, biometricUnlockEnabled: false });
        }),

      enableWithDevice: async () => {
        if (!(await get().refreshDeviceSecurity())) {
          return false;
        }
        if (!(await biometricService.authenticate('Turn on App Lock'))) {
          return false;
        }
        await changeLock(async () => {
          await pinService.removePin();
          await repository.saveSettings({
            appLockEnabled: true,
            biometricUnlockEnabled: get().settings?.biometricUnlockEnabled ?? false,
          });
        });
        return true;
      },

      disableLock: turnOff,

      disableUnusableDeviceLock: async () => {
        if (get().lockMethod !== 'device' || (await get().refreshDeviceSecurity())) {
          return false;
        }
        await turnOff();
        return true;
      },

      verifyPin: (pin) => pinService.verify(pin),
      getPinWaitMs: () => pinService.getWaitMs(),
      authenticateWithDevice: (reason) => biometricService.authenticate(reason),
    };
  });
}

/** App-wide singleton store, wired to the real repository/service. */
export const useSecurityStore = createSecurityStore();

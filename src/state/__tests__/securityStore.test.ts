import { FakeBiometricService } from '@/data/security/FakeBiometricService';
import { InMemorySecurityRepository } from '@/data/security/InMemorySecurityRepository';

import { createTestPinService } from '@/data/security/testPinService';

import { createSecurityStore as createStore } from '../securityStore';

const createSecurityStore = (
  repository: Parameters<typeof createStore>[0],
  biometric: FakeBiometricService,
  pinService = createTestPinService(),
) => createStore(repository, biometric, pinService);

describe('securityStore', () => {
  it('loads defaults (both off, no biometric support) for a never-saved device', async () => {
    const biometric = new FakeBiometricService();
    biometric.supported = false;
    const useStore = createSecurityStore(new InMemorySecurityRepository(), biometric);

    await useStore.getState().load();

    expect(useStore.getState().status).toBe('ready');
    expect(useStore.getState().settings).toBeNull();
    expect(useStore.getState().biometricSupported).toBe(false);
  });

  it('reports biometric support from the injected service', async () => {
    const biometric = new FakeBiometricService();
    biometric.supported = true;
    const useStore = createSecurityStore(new InMemorySecurityRepository(), biometric);

    await useStore.getState().load();

    expect(useStore.getState().biometricSupported).toBe(true);
  });

  it('saves settings and reflects them immediately', async () => {
    const useStore = createSecurityStore(new InMemorySecurityRepository(), new FakeBiometricService());

    const saved = await useStore
      .getState()
      .save({ appLockEnabled: true, biometricUnlockEnabled: true });

    expect(saved.appLockEnabled).toBe(true);
    expect(useStore.getState().settings).toEqual(saved);
    expect(useStore.getState().status).toBe('ready');
  });

  it('surfaces a load failure as an error state', async () => {
    const failingRepository = {
      getSettings: jest.fn().mockRejectedValue(new Error('boom')),
      saveSettings: jest.fn(),
    };
    const useStore = createSecurityStore(failingRepository, new FakeBiometricService());

    await useStore.getState().load();

    expect(useStore.getState().status).toBe('error');
    expect(useStore.getState().error).toBe('boom');
  });

  it('surfaces a save failure as an error state and rethrows', async () => {
    const failingRepository = {
      getSettings: jest.fn().mockResolvedValue(null),
      saveSettings: jest.fn().mockRejectedValue(new Error('nope')),
    };
    const useStore = createSecurityStore(failingRepository, new FakeBiometricService());

    await expect(
      useStore.getState().save({ appLockEnabled: true, biometricUnlockEnabled: false }),
    ).rejects.toThrow('nope');
    expect(useStore.getState().status).toBe('error');
  });
});

describe('securityStore — lock method', () => {
  function setup() {
    const repo = new InMemorySecurityRepository();
    const biometric = new FakeBiometricService();
    const pinService = createTestPinService();
    return { repo, biometric, pinService, useStore: createStore(repo, biometric, pinService) };
  }

  it('turns on with a Metriqo PIN, also on a phone with no screen lock', async () => {
    const { biometric, useStore } = setup();
    biometric.deviceSecurity = false;

    await useStore.getState().enableWithPin('1234');

    expect(useStore.getState()).toMatchObject({ lockMethod: 'pin', status: 'ready' });
    expect(useStore.getState().settings?.appLockEnabled).toBe(true);
    await expect(useStore.getState().verifyPin('1234')).resolves.toEqual({ status: 'ok' });
  });

  it('never turns on when the PIN could not be saved', async () => {
    const { repo, pinService, useStore } = setup();
    jest.spyOn(pinService, 'setPin').mockRejectedValue(new Error('disk full'));

    await expect(useStore.getState().enableWithPin('1234')).rejects.toThrow('disk full');

    expect(await repo.getSettings()).toBeNull();
    expect(useStore.getState()).toMatchObject({ lockMethod: null, status: 'ready' });
  });

  it('turns on with phone security only after one successful unlock (M-11)', async () => {
    const { biometric, repo, useStore } = setup();
    biometric.nextAuthenticateResult = false;
    await expect(useStore.getState().enableWithDevice()).resolves.toBe(false);
    expect(await repo.getSettings()).toBeNull();

    biometric.nextAuthenticateResult = true;
    await expect(useStore.getState().enableWithDevice()).resolves.toBe(true);
    expect(useStore.getState().lockMethod).toBe('device');
  });

  it('refuses phone security on a phone with no screen lock, without prompting', async () => {
    const { biometric, repo, useStore } = setup();
    biometric.deviceSecurity = false;

    await expect(useStore.getState().enableWithDevice()).resolves.toBe(false);

    expect(biometric.authenticateCalls).toEqual([]);
    expect(await repo.getSettings()).toBeNull();
  });

  it('turning off deletes the PIN', async () => {
    const { pinService, useStore } = setup();
    await useStore.getState().enableWithPin('1234');
    await useStore.getState().disableLock();

    expect(useStore.getState().lockMethod).toBeNull();
    await expect(pinService.hasPin()).resolves.toBe(false);
  });

  it('only drops a phone-security lock when the phone really has no screen lock', async () => {
    const { biometric, useStore } = setup();
    await useStore.getState().enableWithDevice();
    await expect(useStore.getState().disableUnusableDeviceLock()).resolves.toBe(false);
    expect(useStore.getState().settings?.appLockEnabled).toBe(true);

    biometric.deviceSecurity = false;
    await expect(useStore.getState().disableUnusableDeviceLock()).resolves.toBe(true);
    expect(useStore.getState().settings?.appLockEnabled).toBe(false);
  });

  it('never drops a PIN lock that way', async () => {
    const { biometric, useStore } = setup();
    biometric.deviceSecurity = false;
    await useStore.getState().enableWithPin('1234');

    await expect(useStore.getState().disableUnusableDeviceLock()).resolves.toBe(false);
    expect(useStore.getState().lockMethod).toBe('pin');
  });
});

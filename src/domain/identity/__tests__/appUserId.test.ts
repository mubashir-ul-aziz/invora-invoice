import { nodeSha256Hex } from '@/lib/testing/nodeSha256';

import {
  APP_USER_ID_NAMESPACE,
  InvalidGoogleSubjectError,
  appUserIdInput,
  deriveRevenueCatAppUserId,
  isValidGoogleSubject,
} from '../appUserId';

const SUB = '109876543210987654321';

describe('RevenueCat App User ID from the Google sub', () => {
  it('is SHA-256("metriqo-rc-v1:" + sub) as lowercase hex — a fixed vector, so the formula can never drift after release', async () => {
    expect(APP_USER_ID_NAMESPACE).toBe('metriqo-rc-v1:');
    expect(appUserIdInput(SUB)).toBe('metriqo-rc-v1:109876543210987654321');
    await expect(deriveRevenueCatAppUserId(SUB, nodeSha256Hex)).resolves.toBe(
      '8e528ce263ad8a794ed2d67b077cc9afdddc3fa6b7d174234c2d48fe2a3d27ff',
    );
  });

  it('the same Google account always gives the same ID (reinstall / another device = a fresh derivation)', async () => {
    const first = await deriveRevenueCatAppUserId(SUB, nodeSha256Hex);
    const afterReinstall = await deriveRevenueCatAppUserId(SUB, nodeSha256Hex);
    const onAnotherDevice = await deriveRevenueCatAppUserId(String(SUB), nodeSha256Hex);
    expect(afterReinstall).toBe(first);
    expect(onAnotherDevice).toBe(first);
  });

  it('different Google accounts get different IDs', async () => {
    const a = await deriveRevenueCatAppUserId(SUB, nodeSha256Hex);
    const b = await deriveRevenueCatAppUserId('118223344556677889900', nodeSha256Hex);
    expect(b).toBe('26ca843ac1a7d0a3ba5b6949acbec1e4c952ea1f6065699341f7808d4b1095be');
    expect(a).not.toBe(b);
  });

  it('is never the raw sub, never anonymous-looking, and never contains the email', async () => {
    const id = await deriveRevenueCatAppUserId(SUB, nodeSha256Hex);
    expect(id).not.toContain(SUB);
    expect(id.startsWith('$RCAnonymousID')).toBe(false);
    expect(id).toMatch(/^[0-9a-f]{64}$/);
  });

  it('accepts an upper-case digest from the platform hasher but always returns lower case', async () => {
    const upper = async (input: string) => (await nodeSha256Hex(input)).toUpperCase();
    await expect(deriveRevenueCatAppUserId(SUB, upper)).resolves.toBe(await deriveRevenueCatAppUserId(SUB, nodeSha256Hex));
  });

  it.each([[''], [' 123'], ['123 '], ['12 3'], ['ü123'], ['x'.repeat(256)]])('rejects an unusable sub %j', async (sub) => {
    expect(isValidGoogleSubject(sub)).toBe(false);
    await expect(deriveRevenueCatAppUserId(sub, nodeSha256Hex)).rejects.toBeInstanceOf(InvalidGoogleSubjectError);
  });

  it('rejects a hasher that does not return a SHA-256 hex digest', async () => {
    await expect(deriveRevenueCatAppUserId(SUB, async () => 'not-a-digest')).rejects.toThrow();
  });
});

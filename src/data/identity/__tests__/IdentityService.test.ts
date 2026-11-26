import { nodeSha256Hex } from '@/lib/testing/nodeSha256';

import { InMemoryUserIdentityRepository } from '../InMemoryUserIdentityRepository';
import { IdentityService } from '../IdentityService';

function makeService(seed: ConstructorParameters<typeof InMemoryUserIdentityRepository>[0] = null) {
  const repository = new InMemoryUserIdentityRepository(seed);
  let nextId = 0;
  const generateId = () => `generated-${(nextId += 1)}`;
  const service = new IdentityService(repository, generateId, () => 1_000);
  return { repository, service, generateId };
}

describe('IdentityService — guest identity (no sign-in required)', () => {
  it('creates a guest identity on first use, without any account prompt', async () => {
    const { service } = makeService();

    const identity = await service.getOrCreateLocalUserId();

    expect(identity).toEqual({
      localUserId: 'generated-1',
      googleUserId: null,
      email: null,
      displayName: null,
      authProvider: 'local',
      accountType: 'guest',
      createdAt: 1_000,
      updatedAt: 1_000,
    });
  });

  it('persists the guest identity so it survives an app restart', async () => {
    const { repository, service } = makeService();
    const first = await service.getOrCreateLocalUserId();

    // A fresh service instance over the same repository — models a restart.
    const restarted = new IdentityService(repository, () => 'should-not-be-used', () => 2_000);
    const second = await restarted.getOrCreateLocalUserId();

    expect(second).toEqual(first);
  });

  it('never regenerates the id on repeated calls within one run', async () => {
    const { service } = makeService();
    await service.getOrCreateLocalUserId();
    await service.getOrCreateLocalUserId();
    const identity = await service.getOrCreateLocalUserId();

    expect(identity.localUserId).toBe('generated-1');
  });

  it('two concurrent first-launch callers get the same guest row (no second UUID)', async () => {
    const { repository, service } = makeService();

    const [a, b] = await Promise.all([service.getOrCreateLocalUserId(), service.getOrCreateLocalUserId()]);

    expect(a.localUserId).toBe('generated-1');
    expect(b.localUserId).toBe('generated-1');
    expect((await repository.read())?.localUserId).toBe('generated-1');
  });

  it('leaves an already-linked (registered) identity untouched', async () => {
    const existing = {
      localUserId: 'stable-id',
      googleUserId: 'google-123',
      email: 'owner@example.com',
      displayName: 'Business Owner',
      authProvider: 'google' as const,
      accountType: 'registered' as const,
      createdAt: 500,
      updatedAt: 900,
    };
    const { service } = makeService(existing);

    const identity = await service.getOrCreateLocalUserId();

    expect(identity).toEqual(existing);
  });
});

describe('IdentityService — Google account linking', () => {
  const profile = { sub: '109876543210987654321', email: 'owner@example.com', name: 'Business Owner', photoUrl: null };

  function makeLinkingService() {
    const repository = new InMemoryUserIdentityRepository();
    let time = 1_000;
    const service = new IdentityService(repository, () => 'local-uuid', () => (time += 1), nodeSha256Hex);
    return { repository, service };
  }

  it('upgrades the guest row in place on sign-in (same localUserId and createdAt)', async () => {
    const { repository, service } = makeLinkingService();
    const guest = await service.getOrCreateLocalUserId();

    const linked = await service.linkGoogleAccount(profile);

    expect(linked).toMatchObject({
      localUserId: guest.localUserId,
      createdAt: guest.createdAt,
      googleUserId: profile.sub,
      email: profile.email,
      displayName: profile.name,
      authProvider: 'google',
      accountType: 'registered',
    });
    expect(await repository.read()).toEqual(linked);
  });

  it('sign-out clears the profile but keeps the last account id (the read-only marker)', async () => {
    const { service } = makeLinkingService();
    await service.linkGoogleAccount(profile);

    const unlinked = await service.unlinkGoogleAccount();

    expect(unlinked).toMatchObject({
      localUserId: 'local-uuid',
      googleUserId: profile.sub,
      email: null,
      displayName: null,
      authProvider: 'local',
      accountType: 'guest',
    });
  });

  it('derives the RevenueCat App User ID only while signed in — never for a guest', async () => {
    const { service } = makeLinkingService();
    const guest = await service.getOrCreateLocalUserId();
    expect(await service.getRevenueCatAppUserId(guest)).toBeNull();

    const linked = await service.linkGoogleAccount(profile);
    expect(await service.getRevenueCatAppUserId(linked)).toBe('8e528ce263ad8a794ed2d67b077cc9afdddc3fa6b7d174234c2d48fe2a3d27ff');

    const signedOut = await service.unlinkGoogleAccount();
    expect(await service.getRevenueCatAppUserId(signedOut)).toBeNull();
  });

  it('the derived ID never depends on the random localUserId (it survives reinstalls)', async () => {
    const a = new IdentityService(new InMemoryUserIdentityRepository(), () => 'install-a', Date.now, nodeSha256Hex);
    const b = new IdentityService(new InMemoryUserIdentityRepository(), () => 'install-b', Date.now, nodeSha256Hex);
    const idA = await a.getRevenueCatAppUserId(await a.linkGoogleAccount(profile));
    const idB = await b.getRevenueCatAppUserId(await b.linkGoogleAccount(profile));
    expect(idA).toBe(idB);
  });
});

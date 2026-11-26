import { AccountService } from '@/data/account/AccountService';
import { FakeAuthService } from '@/data/auth/AuthService';
import { InMemoryUserIdentityRepository } from '@/data/identity/InMemoryUserIdentityRepository';
import { IdentityService } from '@/data/identity/IdentityService';
import { makeHarness } from '@/data/subscription/testFixtures';
import { nodeSha256Hex } from '@/lib/testing/nodeSha256';

import { createAccountStore } from '../accountStore';

const ALICE = { sub: '109876543210987654321', email: 'alice@example.com', name: 'Alice', photoUrl: null };

function setup() {
  const h = makeHarness();
  const identityRepo = new InMemoryUserIdentityRepository();
  const identity = new IdentityService(identityRepo, () => 'local-1', () => h.clock.now, nodeSha256Hex);
  const auth = new FakeAuthService();
  auth.nextResult = { status: 'success', profile: ALICE };
  const service = new AccountService(auth, identity, h.service);
  const store = createAccountStore(() => service);
  return { ...h, identityRepo, auth, store };
}

describe('accountStore', () => {
  it('starts unresolved, signed out and NOT read-only; init loads the guest identity', async () => {
    const s = setup();
    expect(s.store.getState()).toMatchObject({ resolved: false, signedIn: false, readOnly: false });

    await s.store.getState().init();

    expect(s.store.getState()).toMatchObject({ resolved: true, signedIn: false, readOnly: false, profile: null });
  });

  it('sign-in updates the state immediately with the Google name and email', async () => {
    const s = setup();
    await s.store.getState().init();

    const outcome = await s.store.getState().signIn();

    expect(outcome.status).toBe('signed_in');
    expect(s.store.getState()).toMatchObject({
      signedIn: true,
      readOnly: false,
      profile: { name: 'Alice', email: 'alice@example.com' },
      busy: null,
    });
  });

  it('sign-out switches to read-only immediately and drops the profile', async () => {
    const s = setup();
    await s.store.getState().init();
    await s.store.getState().signIn();

    const outcome = await s.store.getState().signOut();

    expect(outcome.status).toBe('signed_out');
    expect(s.store.getState()).toMatchObject({ signedIn: false, readOnly: true, profile: null, busy: null });
  });

  it('a failed (offline) sign-out keeps the signed-in state', async () => {
    const s = setup();
    await s.store.getState().init();
    await s.store.getState().signIn();
    s.connectivity.online = false;

    expect((await s.store.getState().signOut()).status).toBe('network_error');
    expect(s.store.getState()).toMatchObject({ signedIn: true, readOnly: false });
  });

  it('the purchase gate reflects a sign-in that happened inside it', async () => {
    const s = setup();
    await s.store.getState().init();

    expect(await s.store.getState().ensureReadyForPurchase()).toEqual({ status: 'ready' });
    expect(s.store.getState()).toMatchObject({ signedIn: true, profile: { email: 'alice@example.com' } });
  });

  it('cancelled sign-in leaves the state as it was', async () => {
    const s = setup();
    await s.store.getState().init();
    s.auth.nextResult = { status: 'cancelled' };

    expect((await s.store.getState().signIn()).status).toBe('cancelled');
    expect(s.store.getState()).toMatchObject({ signedIn: false, readOnly: false, busy: null });
  });
});

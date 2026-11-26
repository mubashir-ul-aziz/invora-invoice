import { FakeAuthService } from '@/data/auth/AuthService';
import { InMemoryUserIdentityRepository } from '@/data/identity/InMemoryUserIdentityRepository';
import { IdentityService } from '@/data/identity/IdentityService';
import { FakeConnectivityService } from '@/data/subscription/ConnectivityService';
import { FakeRevenueCatAdapter, FakeRevenueCatBackend } from '@/data/subscription/FakeRevenueCatAdapter';
import { FakeSubscriptionCacheSigner, InMemoryRawSubscriptionCacheStore } from '@/data/subscription/InMemorySubscriptionCache';
import { SignedSubscriptionCacheRepository } from '@/data/subscription/SignedSubscriptionCacheRepository';
import { SubscriptionCache } from '@/data/subscription/SubscriptionCache';
import { SubscriptionService } from '@/data/subscription/SubscriptionService';
import { START, activeInfo } from '@/data/subscription/testFixtures';
import { isBusinessReadOnly, isSignedIn } from '@/domain/identity/accountAccess';
import type { GoogleProfile } from '@/domain/identity/types';
import { nodeSha256Hex } from '@/lib/testing/nodeSha256';

import { AccountService } from '../AccountService';

const ALICE: GoogleProfile = { sub: '109876543210987654321', email: 'alice@example.com', name: 'Alice', photoUrl: null };
const BOB: GoogleProfile = { sub: '118223344556677889900', email: 'bob@example.com', name: 'Bob', photoUrl: null };
/** SHA-256("metriqo-rc-v1:" + ALICE.sub) — see appUserId.test.ts. */
const ALICE_APP_USER_ID = '8e528ce263ad8a794ed2d67b077cc9afdddc3fa6b7d174234c2d48fe2a3d27ff';

let uuid = 0;

/**
 * One install of the app on one device: its own identity row, cache and SDK
 * state; RevenueCat's servers and the Play account (`backend`) are shared by
 * every install made from the same backend — a reinstall or a second device.
 */
function install(backend = new FakeRevenueCatBackend(), sdkId?: string) {
  const clock = { now: START };
  const adapter = new FakeRevenueCatAdapter(backend, sdkId);
  adapter.storeKind = 'google_play';
  const connectivity = new FakeConnectivityService(true);
  const cache = new SubscriptionCache(
    new SignedSubscriptionCacheRepository(new InMemoryRawSubscriptionCacheStore(), new FakeSubscriptionCacheSigner()),
  );
  const subscription = new SubscriptionService(adapter, cache, connectivity, () => clock.now, () => undefined);
  const identityRepo = new InMemoryUserIdentityRepository();
  const identity = new IdentityService(identityRepo, () => `local-${(uuid += 1)}`, () => clock.now, nodeSha256Hex);
  const auth = new FakeAuthService();
  auth.nextResult = { status: 'success', profile: ALICE };
  const account = new AccountService(auth, identity, subscription);
  return { backend, clock, adapter, connectivity, subscription, identityRepo, identity, auth, account };
}

type Install = ReturnType<typeof install>;

async function boot(device: Install) {
  await device.subscription.loadCached();
  await device.subscription.refresh('startup');
}

async function signInAs(device: Install, profile: GoogleProfile) {
  device.auth.nextResult = { status: 'success', profile };
  return device.account.signIn();
}

describe('AccountService — Google Sign-In', () => {
  it('links the Google account in place and logs RevenueCat in with the sub-derived App User ID', async () => {
    const d = install();
    await boot(d);
    const guest = await d.identity.getOrCreateLocalUserId();

    const outcome = await signInAs(d, ALICE);

    expect(outcome).toMatchObject({ status: 'signed_in', subscription: 'identified', previousPlanNotCarried: false });
    const identity = await d.identityRepo.read();
    expect(identity).toMatchObject({
      localUserId: guest.localUserId, // same row, upgraded in place
      googleUserId: ALICE.sub,
      email: ALICE.email,
      displayName: ALICE.name,
      authProvider: 'google',
      accountType: 'registered',
    });
    expect(d.adapter.calls.logIn).toEqual([ALICE_APP_USER_ID]);
    expect(d.adapter.appUserId).toBe(ALICE_APP_USER_ID);
  });

  it('a successful sign-in does not mean a paid plan: the plan comes from RevenueCat', async () => {
    const d = install();
    await boot(d);

    await signInAs(d, ALICE);

    expect(d.subscription.getSnapshot().plan).toBe('free');
  });

  it('refreshes the subscription on sign-in: an existing paid customer gets their plan immediately', async () => {
    const backend = new FakeRevenueCatBackend();
    const d = install(backend);
    d.adapter.seedCustomerForUser(ALICE_APP_USER_ID, activeInfo('pro', d.clock.now));
    await boot(d);
    expect(d.subscription.getSnapshot().plan).toBe('free');

    await signInAs(d, ALICE);

    expect(d.subscription.getSnapshot().plan).toBe('pro');
    expect(d.subscription.getSnapshot().syncState).toBe('verified');
  });

  it('cancelled sign-in changes nothing', async () => {
    const d = install();
    await boot(d);
    d.auth.nextResult = { status: 'cancelled' };

    const outcome = await d.account.signIn();

    expect(outcome).toEqual({ status: 'cancelled' });
    expect(isSignedIn(await d.identityRepo.read())).toBe(false);
    expect(d.adapter.calls.logIn).toEqual([]);
  });

  it('failed sign-in changes nothing and passes on the message', async () => {
    const d = install();
    await boot(d);
    d.auth.nextResult = { status: 'failed', reason: 'network', message: 'Connect to the internet to sign in with Google.' };

    const outcome = await d.account.signIn();

    expect(outcome).toMatchObject({ status: 'failed', message: 'Connect to the internet to sign in with Google.' });
    expect(isSignedIn(await d.identityRepo.read())).toBe(false);
    expect(d.adapter.calls.logIn).toEqual([]);
  });

  it('a RevenueCat network error during sign-in keeps the user signed in and retries the identify when back online', async () => {
    const d = install();
    await boot(d);
    d.subscription.startListening();
    d.connectivity.online = false;

    const outcome = await signInAs(d, ALICE);

    expect(outcome).toMatchObject({ status: 'signed_in', subscription: 'network_error' });
    expect(d.adapter.calls.logIn).toEqual([]);
    d.connectivity.setOnline(true);
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    expect(d.adapter.calls.logIn).toEqual([ALICE_APP_USER_ID]);
  });
});

describe('AccountService — same Google account across reinstalls and devices', () => {
  async function aliceBuysPro() {
    const backend = new FakeRevenueCatBackend();
    const phone = install(backend);
    await boot(phone);
    await signInAs(phone, ALICE);
    phone.adapter.onPurchase = () => activeInfo('pro', phone.clock.now);
    expect((await phone.subscription.purchase('pro', 'monthly')).status).toBe('success');
    return { backend, phone };
  }

  it('after uninstall + reinstall, signing in with the same Google account brings the plan back — no Restore needed', async () => {
    const { backend } = await aliceBuysPro();

    // Uninstall + reinstall: fresh SQLite (no identity row, no cache), fresh anonymous SDK, same RevenueCat + Play account.
    const r = install(backend);
    await boot(r);
    expect(r.subscription.getSnapshot().plan).toBe('free');

    await signInAs(r, ALICE);

    expect(r.adapter.appUserId).toBe(ALICE_APP_USER_ID);
    expect(r.subscription.getSnapshot().plan).toBe('pro');
    expect(r.adapter.calls.restore).toBe(0);
  });

  it('on another device the same Google account produces the same App User ID and the same plan', async () => {
    const { backend } = await aliceBuysPro();
    const tablet = install(backend);
    await boot(tablet);

    await signInAs(tablet, ALICE);

    expect(tablet.adapter.calls.logIn).toEqual([ALICE_APP_USER_ID]);
    expect(tablet.subscription.getSnapshot().plan).toBe('pro');
  });

  it('Restore Purchases works for the signed-in account on another device', async () => {
    const { backend } = await aliceBuysPro();
    const tablet = install(backend);
    await boot(tablet);
    await signInAs(tablet, ALICE);

    const restore = await tablet.subscription.restore();

    expect(['restored', 'already_active']).toContain(restore.status);
    expect(tablet.subscription.getSnapshot().plan).toBe('pro');
  });

  it('a different Google account does not get the subscription', async () => {
    const { backend } = await aliceBuysPro();
    const tablet = install(backend);
    await boot(tablet);

    await signInAs(tablet, BOB);

    expect(tablet.subscription.getSnapshot().plan).toBe('free');
  });

  it('a stale (offline-cache) Free answer never overwrites the verified paid plan of the signed-in account', async () => {
    const { phone } = await aliceBuysPro();
    // RevenueCat's SDK answers from its offline cache: requestDate far in the past, no entitlement.
    phone.adapter.setCustomerInfo({ entitlements: { active: {}, all: {} }, requestDateMillis: phone.clock.now - 3 * 60 * 60 * 1000 });

    await phone.subscription.refresh('foreground');

    expect(phone.subscription.getSnapshot().plan).toBe('pro');
  });
});

describe('AccountService — Sign Out', () => {
  it('returns RevenueCat to an anonymous ID, drops to Free, and keeps the last account as the read-only marker', async () => {
    const backend = new FakeRevenueCatBackend();
    const d = install(backend);
    d.adapter.seedCustomerForUser(ALICE_APP_USER_ID, activeInfo('business', d.clock.now));
    await boot(d);
    await signInAs(d, ALICE);
    expect(d.subscription.getSnapshot().plan).toBe('business');

    const outcome = await d.account.signOut();

    expect(outcome.status).toBe('signed_out');
    expect(d.adapter.calls.logOut).toBe(1);
    expect(d.adapter.appUserId.startsWith('$RCAnonymousID')).toBe(true);
    expect(d.subscription.getSnapshot().plan).toBe('free');
    const identity = await d.identityRepo.read();
    expect(identity).toMatchObject({
      googleUserId: ALICE.sub,
      email: null,
      displayName: null,
      authProvider: 'local',
      accountType: 'guest',
    });
    expect(isBusinessReadOnly(identity)).toBe(true);
    expect(d.auth.calls.signOut).toBe(1);
    // The subscription itself is untouched on RevenueCat — it is still Alice's.
    expect(backend.customer(ALICE_APP_USER_ID).entitlements.active).not.toEqual({});
  });

  it('offline: refuses to sign out and leaves everything exactly as it was', async () => {
    const d = install();
    await boot(d);
    await signInAs(d, ALICE);
    d.connectivity.online = false;

    const outcome = await d.account.signOut();

    expect(outcome).toEqual({ status: 'network_error' });
    expect(isSignedIn(await d.identityRepo.read())).toBe(true);
    expect(d.adapter.appUserId).toBe(ALICE_APP_USER_ID);
    expect(d.auth.calls.signOut).toBe(0);
  });

  it('RevenueCat refusing the logout leaves the user signed in', async () => {
    const d = install();
    await boot(d);
    await signInAs(d, ALICE);
    d.adapter.failNext('unknown');

    const outcome = await d.account.signOut();

    expect(outcome.status).toBe('failed');
    expect(isSignedIn(await d.identityRepo.read())).toBe(true);
  });

  it('signing in again with the same account restores access and the plan, without prompting about a switch', async () => {
    const d = install();
    d.adapter.seedCustomerForUser(ALICE_APP_USER_ID, activeInfo('pro', d.clock.now));
    await boot(d);
    await signInAs(d, ALICE);
    await d.account.signOut();

    const again = await signInAs(d, ALICE);

    expect(again.status).toBe('signed_in');
    expect(isBusinessReadOnly(await d.identityRepo.read())).toBe(false);
    expect(d.subscription.getSnapshot().plan).toBe('pro');
  });

  it('no-op when nobody is signed in', async () => {
    const d = install();
    await boot(d);
    expect(await d.account.signOut()).toEqual({ status: 'not_signed_in' });
    expect(d.adapter.calls.logOut).toBe(0);
  });
});

describe('AccountService — account switching', () => {
  it('refuses a different Google account: nothing is linked and the data stays read-only for the owner', async () => {
    const d = install();
    await boot(d);
    await signInAs(d, ALICE);
    await d.account.signOut();
    const logInsBefore = d.adapter.calls.logIn.length;

    const outcome = await signInAs(d, BOB);

    expect(outcome).toEqual({ status: 'different_account', ownerEmailHint: 'a••••@example.com' });
    expect(await d.identityRepo.read()).toMatchObject({ googleUserId: ALICE.sub, accountType: 'guest', email: null });
    expect(isBusinessReadOnly(await d.identityRepo.read())).toBe(true);
    expect(d.auth.calls.signOut).toBe(2); // the Google session Bob opened is closed again
    // RevenueCat is never told about Bob: the owner's identity mapping is untouched.
    expect(d.adapter.calls.logIn.length).toBe(logInsBefore);
    expect(d.adapter.calls.logIn).not.toContain(await d.identity.appUserIdForSubject(BOB.sub));
  });

  it("the owner can still sign in after a refused account, and RevenueCat goes back to the owner's ID", async () => {
    const d = install();
    d.adapter.seedCustomerForUser(ALICE_APP_USER_ID, activeInfo('pro', d.clock.now));
    await boot(d);
    await signInAs(d, ALICE);
    await d.account.signOut();
    await signInAs(d, BOB);

    const outcome = await signInAs(d, ALICE);

    expect(outcome.status).toBe('signed_in');
    expect(await d.identityRepo.read()).toMatchObject({ googleUserId: ALICE.sub, accountType: 'registered' });
    expect(d.adapter.appUserId).toBe(ALICE_APP_USER_ID);
    expect(d.subscription.getSnapshot().plan).toBe('pro');
  });

  it("a guest who never signed in: the first account to sign in claims the device's data", async () => {
    const d = install();
    await boot(d);

    expect((await signInAs(d, BOB)).status).toBe('signed_in');
    await d.account.signOut();

    expect((await signInAs(d, ALICE)).status).toBe('different_account');
    expect((await d.identityRepo.read())?.googleUserId).toBe(BOB.sub);
  });

  it('a paying legacy install on an identified (UUID) RevenueCat ID is told to Restore after signing in — RevenueCat does not merge identified IDs', async () => {
    const backend = new FakeRevenueCatBackend();
    const d = install(backend, 'legacy-local-uuid');
    d.adapter.setCustomerInfo(activeInfo('starter', d.clock.now));
    backend.receipt = { info: activeInfo('starter', d.clock.now), ownerAppUserId: 'legacy-local-uuid' };
    await boot(d);
    expect(d.subscription.getSnapshot().plan).toBe('starter');

    const outcome = await signInAs(d, ALICE);

    expect(outcome).toMatchObject({ status: 'signed_in', previousPlanNotCarried: true });
    // "Restore Purchases" (Transfer behavior) moves the Play subscription to the account.
    expect((await d.subscription.restore()).status).toBe('restored');
    expect(d.subscription.getSnapshot().plan).toBe('starter');
    expect(backend.receipt?.ownerAppUserId).toBe(ALICE_APP_USER_ID);
  });
});

describe('AccountService — sign-in before purchasing', () => {
  it('signed out: opens Google Sign-In first, then identifies, then clears the gate', async () => {
    const d = install();
    await boot(d);

    const gate = await d.account.ensureReadyForPurchase();

    expect(gate).toEqual({ status: 'ready' });
    expect(d.auth.calls.signIn).toBe(1);
    expect(d.adapter.appUserId).toBe(ALICE_APP_USER_ID);
  });

  it('already signed in: no sign-in prompt', async () => {
    const d = install();
    await boot(d);
    await signInAs(d, ALICE);

    const gate = await d.account.ensureReadyForPurchase();

    expect(gate).toEqual({ status: 'ready' });
    expect(d.auth.calls.signIn).toBe(1);
  });

  it('cancelled sign-in blocks the purchase', async () => {
    const d = install();
    await boot(d);
    d.auth.nextResult = { status: 'cancelled' };

    expect(await d.account.ensureReadyForPurchase()).toEqual({
      status: 'sign_in_cancelled',
    });
    expect(d.adapter.calls.logIn).toEqual([]);
  });

  it('failed sign-in blocks the purchase', async () => {
    const d = install();
    await boot(d);
    d.auth.nextResult = { status: 'failed', reason: 'unknown', message: 'Google sign-in failed. Please try again.' };

    expect(await d.account.ensureReadyForPurchase()).toEqual({
      status: 'sign_in_failed',
      message: 'Google sign-in failed. Please try again.',
    });
  });

  it('a different Google account at the purchase gate is refused, so no purchase can start under it', async () => {
    const d = install();
    await boot(d);
    await signInAs(d, ALICE);
    await d.account.signOut();
    d.auth.nextResult = { status: 'success', profile: BOB };

    const gate = await d.account.ensureReadyForPurchase();

    expect(gate).toMatchObject({ status: 'sign_in_failed', message: expect.stringContaining('a••••@example.com') });
    expect(d.adapter.appUserId).not.toBe(await d.identity.appUserIdForSubject(BOB.sub));
  });

  it('signed in, but RevenueCat not yet on the account (offline): blocks the purchase so it can never land on an anonymous ID', async () => {
    const d = install();
    await boot(d);
    d.connectivity.online = false;
    await signInAs(d, ALICE);

    const gate = await d.account.ensureReadyForPurchase();

    expect(gate).toEqual({ status: 'network_error' });
    expect(d.adapter.appUserId).not.toBe(ALICE_APP_USER_ID);
  });
});

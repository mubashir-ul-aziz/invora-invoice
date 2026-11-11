import { FakeRevenueCatAdapter, FakeRevenueCatBackend } from '../FakeRevenueCatAdapter';
import { DAY, EMPTY_CUSTOMER_INFO, activeInfo, makeHarness } from '../testFixtures';

const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

/** Holds an adapter call until `release()`. */
function gate() {
  let release: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => (release = resolve));
  return { promise, release };
}

describe('FakeRevenueCatAdapter models RevenueCat identity', () => {
  it('starts every install on its own anonymous ID', () => {
    const backend = new FakeRevenueCatBackend();
    const first = new FakeRevenueCatAdapter(backend);
    const second = first.reinstall();
    expect(first.appUserId).toMatch(/^\$RCAnonymousID:/);
    expect(second.appUserId).toMatch(/^\$RCAnonymousID:/);
    expect(second.appUserId).not.toBe(first.appUserId);
  });

  it('logIn merges only from an anonymous ID', async () => {
    const now = Date.now();
    const anonymous = new FakeRevenueCatAdapter();
    anonymous.setCustomerInfo(activeInfo('pro', now));
    await anonymous.logIn('acct-a');
    expect(anonymous.customerInfo.entitlements.active).not.toEqual({});

    const identified = new FakeRevenueCatAdapter(new FakeRevenueCatBackend(), 'acct-x');
    identified.setCustomerInfo(activeInfo('pro', now));
    await identified.logIn('acct-y');
    expect(identified.customerInfo.entitlements.active).toEqual({});
  });

  it('logOut from an anonymous ID is an error, like the real SDK', async () => {
    await expect(new FakeRevenueCatAdapter().logOut()).rejects.toMatchObject({ kind: 'unknown' });
  });
});

describe('SubscriptionService — sync state (defect 7)', () => {
  it('moves from checking to verified once RevenueCat answers', async () => {
    const h = makeHarness();
    expect((await h.service.loadCached()).syncState).toBe('checking');
    expect((await h.service.refresh()).syncState).toBe('verified');
  });

  it('is offline without a connection, and error when RevenueCat fails or is missing', async () => {
    const h = makeHarness();
    h.connectivity.setOnline(false);
    expect((await h.service.refresh()).syncState).toBe('offline');

    h.connectivity.setOnline(true);
    h.adapter.failNext('unknown');
    expect((await h.service.refresh()).syncState).toBe('error');

    h.adapter.available = false;
    expect((await h.service.refresh()).syncState).toBe('error');
  });
});

describe('SubscriptionService — a stale SDK answer never replaces a verified paid plan (defect 1)', () => {
  it('keeps the verified plan when only the SDK cache answers, and accepts a fresh Free', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now));
    await h.service.refresh();

    h.clock.now += DAY;
    // The SDK's offline cache: an old answer that says Free.
    h.adapter.setCustomerInfo({ ...EMPTY_CUSTOMER_INFO, requestDateMillis: h.clock.now - 2 * DAY });
    const stale = await h.service.refresh();
    expect(stale.plan).toBe('pro');
    expect(stale.syncState).toBe('offline');
    expect((await h.rawStore.read())?.record.plan).toBe('pro');

    // RevenueCat answering now is authoritative, including a real lapse.
    h.adapter.setCustomerInfo({ ...EMPTY_CUSTOMER_INFO, requestDateMillis: h.clock.now });
    const fresh = await h.service.refresh();
    expect(fresh.plan).toBe('free');
    expect(fresh.syncState).toBe('verified');
  });
});

describe('SubscriptionService — listener updates are tied to the current identity (defect 2)', () => {
  it('drops an update that arrives while an identity switch is running', async () => {
    const h = makeHarness();
    h.service.startListening();
    await h.service.loadCached();
    h.adapter.seedCustomerForUser('acct-1', activeInfo('business', h.clock.now));
    const hold = gate();
    const logIn = h.adapter.logIn.bind(h.adapter);
    h.adapter.logIn = async (id) => {
      await hold.promise;
      return logIn(id);
    };

    const switching = h.service.identifyUser('acct-1');
    await flush();
    h.adapter.emit(activeInfo('unlimited', h.clock.now)); // the previous identity's update
    await flush();
    expect(h.service.getSnapshot().plan).toBe('free');

    hold.release();
    await switching;
    expect(h.service.getSnapshot().plan).toBe('business');
  });

  it('drops an update when the SDK is no longer on the ID the service knows', async () => {
    const h = makeHarness();
    h.service.startListening();
    await h.service.identifyUser('acct-1');
    h.adapter.appUserId = 'someone-else'; // changed outside the service

    h.adapter.emit(activeInfo('pro', h.clock.now));
    await flush();

    expect(h.service.getSnapshot().plan).toBe('free');
  });

  it('still applies a normal push for the current identity (renewal, purchase elsewhere)', async () => {
    const h = makeHarness();
    h.service.startListening();
    await h.service.loadCached();

    h.adapter.emit(activeInfo('pro', h.clock.now));
    await flush();

    expect(h.service.getSnapshot().plan).toBe('pro');
  });
});

describe('SubscriptionService — "already purchased" is only success when it is active here (defect 3)', () => {
  it.each(['already_purchased', 'receipt_in_use'] as const)(
    '%s while this ID is Free says the subscription is on another account, not "already subscribed"',
    async (kind) => {
      const h = makeHarness();
      await h.service.refresh();
      h.adapter.failNextPurchase(kind);

      const outcome = await h.service.purchase('starter', 'monthly');

      expect(outcome.status).toBe('owned_by_other_account');
      expect(h.service.getSnapshot().plan).toBe('free');
    },
  );

  it('already_purchased while RevenueCat confirms a plan here is "already subscribed"', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('starter', h.clock.now));
    await h.service.refresh();
    h.adapter.failNextPurchase('already_purchased');

    expect((await h.service.purchase('pro', 'monthly')).status).toBe('already_subscribed');
  });
});

describe('SubscriptionService — restore and receipts (defect 4)', () => {
  function withReceiptOwnedBy(owner: string) {
    const h = makeHarness();
    h.adapter.storeKind = 'google_play';
    h.adapter.seedCustomerForUser(owner, activeInfo('pro', h.clock.now));
    h.adapter.backend.receipt = { info: activeInfo('pro', h.clock.now), ownerAppUserId: owner };
    return h;
  }

  it('"Transfer to new App User ID" moves the Play purchase here, and the old ID loses it', async () => {
    const h = withReceiptOwnedBy('old-install');

    const outcome = await h.service.restore();

    expect(outcome.status).toBe('restored');
    expect(h.service.getSnapshot().plan).toBe('pro');
    expect(h.adapter.backend.customer('old-install').entitlements.active).toEqual({});
  });

  it('reports a receipt owned by another ID instead of a raw SDK error when RevenueCat will not move it', async () => {
    const h = withReceiptOwnedBy('old-install');
    h.adapter.backend.restoreBehavior = 'keep_with_original';

    expect(await h.service.restore()).toEqual({ status: 'receipt_in_use' });
    expect(h.service.getSnapshot().plan).toBe('free');
  });
});

describe('SubscriptionService — identity comes from the SDK, not from storage (defect 5)', () => {
  it('logs in when the cache claims an ID the SDK is no longer on', async () => {
    const h = makeHarness();
    await h.service.identifyUser('acct-1');
    h.adapter.appUserId = h.adapter.backend.newAnonymousId(); // the SDK was reset; the cache still says acct-1

    const outcome = await h.service.identifyUser('acct-1');

    expect(outcome.status).toBe('identified');
    expect(h.adapter.calls.logIn).toEqual(['acct-1', 'acct-1']);
  });

  it('is a no-op when the SDK is already on the ID, even with nothing cached', async () => {
    const h = makeHarness();
    h.adapter.appUserId = 'acct-1';

    expect((await h.service.identifyUser('acct-1')).status).toBe('already_identified');
    expect(h.adapter.calls.logIn).toEqual([]);
  });

  it('never honours a cached plan that was verified under a different ID', async () => {
    const h = makeHarness();
    await h.service.identifyUser('acct-1');
    h.adapter.setCustomerInfo(activeInfo('unlimited', h.clock.now));
    await h.service.refresh();

    h.adapter.appUserId = 'acct-2';
    const cold = await h.restart().loadCached();

    expect(cold.plan).toBe('free');
    expect(cold.trust).toBe('none');
    expect(cold.syncState).toBe('checking');
  });
});

describe('SubscriptionService — a failed identify is retried when the connection returns (defect 6)', () => {
  it('logs in once back online, then refreshes', async () => {
    const h = makeHarness();
    h.service.startListening();
    h.adapter.seedCustomerForUser('acct-1', activeInfo('pro', h.clock.now));
    h.connectivity.setOnline(false);

    expect((await h.service.identifyUser('acct-1')).status).toBe('network_error');
    expect(h.adapter.calls.logIn).toEqual([]);

    h.connectivity.setOnline(true);
    await flush();
    await flush();

    expect(h.adapter.calls.logIn).toEqual(['acct-1']);
    expect(h.service.getSnapshot().plan).toBe('pro');
  });

  it('also retries after a network error from logIn itself', async () => {
    const h = makeHarness();
    h.service.startListening();
    h.adapter.failNext('network');

    expect((await h.service.identifyUser('acct-1')).status).toBe('network_error');
    h.connectivity.setOnline(false);
    h.connectivity.setOnline(true);
    await flush();
    await flush();

    expect(h.adapter.calls.logIn).toEqual(['acct-1', 'acct-1']);
    expect(h.adapter.appUserId).toBe('acct-1');
  });
});

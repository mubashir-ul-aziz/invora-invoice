import { serializeCacheRecord } from '@/domain/subscription/cacheCodec';
import { OFFLINE_GRACE_MS } from '@/domain/subscription/offlinePolicy';
import { EMPTY_CACHE_RECORD } from '@/domain/subscription/types';
import { InvoiceUsageTracker } from '../InvoiceUsageTracker';
import { DAY, activeInfo, lapsedInfo, makeHarness } from '../testFixtures';

const HOUR = 3_600_000;

describe('SubscriptionService — verification timestamp', () => {
  it('a fresh RevenueCat answer stamps lastVerifiedAt with RevenueCat’s own time', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now, { requestDate: h.clock.now - 1000 }));

    await h.service.refresh('startup');

    expect((await h.cache.read()).lastVerifiedAt).toBe(h.clock.now - 1000);
    expect(h.service.getSnapshot().verification).toEqual({ lastVerifiedAt: h.clock.now - 1000 });
  });

  it('the SDK’s cached answer (old request date) does not count as a verification', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now));
    await h.service.refresh();
    const verifiedAt = (await h.cache.read()).lastVerifiedAt;

    h.clock.now += 2 * DAY;
    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now, { requestDate: h.clock.now - 2 * DAY }));
    await h.service.refresh();

    expect((await h.cache.read()).lastVerifiedAt).toBe(verifiedAt);
  });

  it('a failed request does not move lastVerifiedAt', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now));
    await h.service.refresh();
    const verifiedAt = (await h.cache.read()).lastVerifiedAt;

    h.clock.now += HOUR;
    h.adapter.failNext('network');
    await h.service.refresh();

    expect((await h.cache.read()).lastVerifiedAt).toBe(verifiedAt);
  });

  it('no longer writes firstLaunchAt, but preserves a value already stored', async () => {
    const fresh = makeHarness();
    await fresh.service.loadCached();
    expect((await fresh.cache.read()).firstLaunchAt).toBeNull();

    const existing = makeHarness();
    await existing.cache.update((current) => ({ ...current, firstLaunchAt: 1234 }));
    existing.adapter.setCustomerInfo(activeInfo('pro', existing.clock.now));
    await existing.service.refresh();
    expect((await existing.cache.read()).firstLaunchAt).toBe(1234);
  });
});

describe('offline access has no time-based lockout', () => {
  it('a Free user offline for a year stays on Free with Free limits', async () => {
    const h = makeHarness();
    await h.service.loadCached();
    await h.service.refresh();
    h.connectivity.setOnline(false);
    h.clock.now += 365 * DAY;
    await h.service.refresh();

    expect(h.service.getSnapshot().plan).toBe('free');
  });

  it('a Free user who never reached RevenueCat stays on Free', async () => {
    const h = makeHarness();
    h.connectivity.setOnline(false);
    await h.service.loadCached();
    h.clock.now += 30 * DAY;
    await h.service.refresh();

    expect(h.service.getSnapshot()).toMatchObject({ plan: 'free' });
  });

  it('a paid plan keeps working offline well past 24 hours', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('business', h.clock.now));
    await h.service.refresh();

    h.connectivity.setOnline(false);
    h.clock.now += 2 * DAY;
    await h.service.refresh();

    expect(h.service.getSnapshot()).toMatchObject({ plan: 'business', status: 'OFFLINE' });
  });

  it('a paid plan keeps working until the 3-day boundary, then uses Free limits', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('business', h.clock.now));
    await h.service.refresh();
    h.connectivity.setOnline(false);

    h.clock.now += OFFLINE_GRACE_MS - HOUR;
    await h.service.refresh();
    expect(h.service.getSnapshot()).toMatchObject({ plan: 'business', trust: 'cached' });

    h.clock.now += 2 * HOUR;
    await h.service.refresh();
    expect(h.service.getSnapshot()).toMatchObject({ plan: 'free', trust: 'stale' });
  });

  it('a successful sync restores the paid plan straight after the grace ran out', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('business', h.clock.now));
    await h.service.refresh();
    h.connectivity.setOnline(false);
    h.clock.now += 5 * DAY;
    await h.service.refresh();
    expect(h.service.getSnapshot().plan).toBe('free');

    h.adapter.setCustomerInfo(activeInfo('business', h.clock.now));
    h.connectivity.setOnline(true); // the reconnect listener refreshes
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
    await h.service.refresh();

    expect(h.service.getSnapshot()).toMatchObject({ plan: 'business', trust: 'verified' });
  });

  it('rolling the device clock back cannot extend the grace', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('business', h.clock.now));
    await h.service.refresh();
    h.connectivity.setOnline(false);
    h.clock.now += 4 * DAY;
    await h.service.refresh();

    h.clock.now -= 3 * DAY;
    const restarted = h.restart();
    await restarted.loadCached();
    expect(restarted.getSnapshot().plan).toBe('free');
  });

  it('a fresh answer saying the subscription lapsed takes effect immediately online', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now));
    await h.service.refresh();
    h.adapter.setCustomerInfo(lapsedInfo('pro', h.clock.now));
    await h.service.refresh();

    expect(h.service.getSnapshot().plan).toBe('free');
  });
});

describe('SubscriptionService.verifyNow ("Refresh Plan")', () => {
  it('reports verified only for a fresh answer', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('starter', h.clock.now));
    await expect(h.service.verifyNow()).resolves.toMatchObject({ status: 'verified', snapshot: { plan: 'starter' } });
  });

  it('reports offline (pending, not expired) without calling RevenueCat', async () => {
    const h = makeHarness();
    h.connectivity.setOnline(false);
    const outcome = await h.service.verifyNow();
    expect(outcome.status).toBe('offline');
  });

  it('reports unreachable when RevenueCat fails or only a cached answer comes back', async () => {
    const h = makeHarness();
    h.adapter.failNext('network');
    await expect(h.service.verifyNow()).resolves.toMatchObject({ status: 'unreachable' });

    h.adapter.setCustomerInfo(activeInfo('pro', h.clock.now, { requestDate: h.clock.now - DAY }));
    await expect(h.service.verifyNow()).resolves.toMatchObject({ status: 'unreachable' });
  });

  it('reports unavailable when RevenueCat is not configured', async () => {
    const h = makeHarness();
    h.adapter.available = false;
    await expect(h.service.verifyNow()).resolves.toMatchObject({ status: 'unavailable' });
  });
});

describe('subscription cache signature compatibility', () => {
  it('a row signed before the verification fields existed still verifies (same bytes)', () => {
    const legacy = { ...EMPTY_CACHE_RECORD, plan: 'pro' as const, isActive: true, source: 'revenuecat' as const };
    expect(serializeCacheRecord(legacy)).toBe(
      JSON.stringify(['pro', 1, null, 0, 0, null, null, 'revenuecat', 0, null, null, null]),
    );
  });

  it('hand-clearing lastVerifiedAt changes the signed bytes, so the row is rejected', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('business', h.clock.now));
    await h.service.loadCached();
    await h.service.refresh();

    h.rawStore.tamper({ lastVerifiedAt: null, firstLaunchAt: null });

    await expect(h.cache.read()).resolves.toEqual(EMPTY_CACHE_RECORD);
  });
});

describe('invoice usage after a backup import', () => {
  it('keeps this device’s monthly count even when the restored data has fewer invoices this month', async () => {
    const h = makeHarness();
    h.adapter.setCustomerInfo(activeInfo('starter', h.clock.now));
    await h.service.refresh();
    let rowsThisMonth = 4;
    const tracker = new InvoiceUsageTracker({ countCreatedBetween: async () => rowsThisMonth }, h.cache, () => h.clock.now);
    await tracker.recordCreated();
    expect((await tracker.getUsage()).used).toBe(4);

    rowsThisMonth = 1; // a backup with fewer invoices this month replaced the data
    expect((await tracker.getUsage()).used).toBe(4);
    expect((await h.cache.read()).lastVerifiedAt).not.toBeNull();
  });
});

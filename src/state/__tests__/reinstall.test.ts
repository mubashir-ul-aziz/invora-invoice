import { InMemoryUserIdentityRepository } from '@/data/identity/InMemoryUserIdentityRepository';
import { IdentityService } from '@/data/identity/IdentityService';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { FakeConnectivityService } from '@/data/subscription/ConnectivityService';
import { EntitlementService } from '@/data/subscription/EntitlementService';
import { FakeRevenueCatAdapter, FakeRevenueCatBackend } from '@/data/subscription/FakeRevenueCatAdapter';
import { FakeSubscriptionCacheSigner, InMemoryRawSubscriptionCacheStore } from '@/data/subscription/InMemorySubscriptionCache';
import { InvoiceUsageTracker } from '@/data/subscription/InvoiceUsageTracker';
import { SignedSubscriptionCacheRepository } from '@/data/subscription/SignedSubscriptionCacheRepository';
import { SubscriptionCache } from '@/data/subscription/SubscriptionCache';
import { SubscriptionService } from '@/data/subscription/SubscriptionService';
import { START, activeInfo } from '@/data/subscription/testFixtures';
import { describeCurrentPlan } from '@/domain/subscription/formatting';

import { createSubscriptionStore } from '../subscriptionStore';

const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

/** Like `randomUUID()`: never repeats, across installs too. */
let uuidCount = 0;
const randomUuid = () => `local-uuid-${(uuidCount += 1)}`;

/**
 * One install of the app: its own SQLite (cache, identity row), its own SDK
 * state (`adapter`), sharing RevenueCat and the Play account with every
 * other install made from the same backend. Uninstalling loses everything
 * here except what the adapter's backend holds.
 */
function install(adapter: FakeRevenueCatAdapter, clock: { now: number }, online = true) {
  const rawStore = new InMemoryRawSubscriptionCacheStore();
  const cache = new SubscriptionCache(new SignedSubscriptionCacheRepository(rawStore, new FakeSubscriptionCacheSigner()));
  const connectivity = new FakeConnectivityService(online);
  const service = new SubscriptionService(adapter, cache, connectivity, () => clock.now, () => undefined);
  const tracker = new InvoiceUsageTracker(new InMemoryInvoiceRepository(), cache, () => clock.now);
  const identity = new IdentityService(new InMemoryUserIdentityRepository(), randomUuid, () => clock.now);
  const store = createSubscriptionStore(
    () => service,
    () => new EntitlementService(service, tracker),
    jest.fn().mockResolvedValue(true),
    () => identity,
    // These scenarios model guests who bought before purchases required Google Sign-In, so the gate is open here.
    async () => ({ status: 'ready' }),
  );
  return { adapter, service, store, connectivity };
}

/** A paying guest on Google Play. */
async function payingGuest(backend = new FakeRevenueCatBackend(), sdkId?: string) {
  const clock = { now: START };
  const adapter = new FakeRevenueCatAdapter(backend, sdkId);
  adapter.storeKind = 'google_play';
  const first = install(adapter, clock);
  await first.store.getState().init();
  adapter.onPurchase = () => activeInfo('pro', clock.now);
  expect((await first.store.getState().purchase('pro', 'monthly')).status).toBe('success');
  return { clock, adapter, first };
}

describe('Paid user uninstalls and reinstalls (audit section 2)', () => {
  it('reads as "checking" — never "Free" — until RevenueCat answers', async () => {
    const { clock, adapter } = await payingGuest();
    const reinstalled = adapter.reinstall();
    const hold = { release: () => undefined as void };
    const getCustomerInfo = reinstalled.getCustomerInfo.bind(reinstalled);
    reinstalled.getCustomerInfo = async (options) => {
      await new Promise<void>((resolve) => (hold.release = resolve));
      return getCustomerInfo(options);
    };
    const second = install(reinstalled, clock);

    const starting = second.store.getState().init();
    for (let i = 0; i < 20 && !second.store.getState().resolved; i += 1) await flush();
    await flush();

    expect(describeCurrentPlan(second.store.getState().snapshot).name).toBe('Checking…');
    expect(second.store.getState().displayStatus).toBe('LOADING');
    hold.release();
    await starting;
  });

  it('as a guest: never restores on its own; one Restore tap (confirmed in the UI) brings the plan back', async () => {
    const { clock, adapter } = await payingGuest();
    const reinstalled = adapter.reinstall();
    const second = install(reinstalled, clock);

    await second.store.getState().init();

    expect(reinstalled.calls.restore).toBe(0);
    expect(reinstalled.calls.logIn).toEqual([]);
    expect(second.store.getState().snapshot.plan).toBe('free');

    const outcome = await second.store.getState().restore();

    expect(outcome.status).toBe('restored');
    expect(second.store.getState().snapshot.plan).toBe('pro');
    expect(adapter.backend.customer(adapter.appUserId).entitlements.active).toEqual({});
  });

  it(
    'keeps the subscription when Android restores the SDK identity from a backup — ' +
      'the original bug logged in a fresh UUID here and showed Free',
    async () => {
      // An existing guest from the old code: logged in to RevenueCat as its SQLite UUID.
      const { clock, adapter } = await payingGuest(new FakeRevenueCatBackend(), 'legacy-sqlite-uuid');

      const reinstalled = adapter.reinstall({ keepSdkIdentity: true });
      const second = install(reinstalled, clock);
      await second.store.getState().init();

      expect(second.store.getState().snapshot.plan).toBe('pro');
      expect(reinstalled.calls.logIn).toEqual([]);
      expect(reinstalled.calls.restore).toBe(0);

      // What the old startup did — logIn(new random UUID) from an identified ID — does not merge:
      const oldBehaviour = adapter.reinstall({ keepSdkIdentity: true });
      await oldBehaviour.logIn('local-uuid-new');
      expect(oldBehaviour.customerInfo.entitlements.active).toEqual({});
    },
  );

  it('offline after a reinstall with no cache: says "not verified", never "Free", and applies Free limits', async () => {
    const { clock, adapter } = await payingGuest();
    const second = install(adapter.reinstall(), clock, false);

    await second.store.getState().init();

    const state = second.store.getState();
    expect(state.snapshot.plan).toBe('free');
    expect(state.snapshot.syncState).toBe('offline');
    expect(describeCurrentPlan(state.snapshot).badge).toBe('Plan not verified');
    expect(state.displayStatus).toBe('UNKNOWN');
  });
});

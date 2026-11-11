/**
 * Subscription and identity changes must never touch business data. These
 * run the real `Sqlite*` cache and identity repositories against a real
 * in-memory SQLite database built from the app's own schema, and compare
 * every business table's row count before and after each change.
 */
import { getTestDatabase } from '@/data/db/testSqliteDatabase';
import { SqliteUserIdentityRepository } from '@/data/identity/SqliteUserIdentityRepository';
import { IdentityService } from '@/data/identity/IdentityService';

import { FakeConnectivityService } from '../ConnectivityService';
import { FakeRevenueCatAdapter } from '../FakeRevenueCatAdapter';
import { FakeSubscriptionCacheSigner } from '../InMemorySubscriptionCache';
import { SignedSubscriptionCacheRepository } from '../SignedSubscriptionCacheRepository';
import { SqliteRawSubscriptionCacheStore } from '../SqliteRawSubscriptionCacheStore';
import { SubscriptionCache } from '../SubscriptionCache';
import { SubscriptionService } from '../SubscriptionService';
import { DAY, START, activeInfo, lapsedInfo } from '../testFixtures';

jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

function setup() {
  const db = getTestDatabase();
  db.seedBusinessData();
  const clock = { now: START };
  const adapter = new FakeRevenueCatAdapter();
  adapter.storeKind = 'google_play';
  const connectivity = new FakeConnectivityService(true);
  const cache = new SubscriptionCache(
    new SignedSubscriptionCacheRepository(new SqliteRawSubscriptionCacheStore(), new FakeSubscriptionCacheSigner()),
  );
  const service = new SubscriptionService(adapter, cache, connectivity, () => clock.now, () => undefined);
  const identity = new IdentityService(new SqliteUserIdentityRepository(), () => 'local-uuid', () => clock.now);
  return { db, clock, adapter, connectivity, service, identity };
}

describe('business data across subscription and identity changes (real SQLite)', () => {
  beforeEach(() => {
    require('@/data/db/client').__resetDatabaseForTests();
  });

  it('seeds rows in every business table', () => {
    const { db } = setup();
    expect(Object.values(db.businessRowCounts()).every((count) => count > 0)).toBe(true);
  });

  it('purchase, refresh, plan change, restore, expiry, identify and sign-out leave every business table unchanged', async () => {
    const s = setup();
    const before = s.db.businessRowCounts();
    const check = () => expect(s.db.businessRowCounts()).toEqual(before);

    await s.identity.getOrCreateLocalUserId();
    await s.service.loadCached();
    await s.service.refresh('startup');
    check();

    s.adapter.onPurchase = () => activeInfo('starter', s.clock.now);
    expect((await s.service.purchase('starter', 'monthly')).status).toBe('success');
    check();

    s.adapter.onPurchase = () => activeInfo('pro', s.clock.now);
    await s.service.purchase('pro', 'monthly');
    check();

    await s.service.restore();
    check();

    expect((await s.service.identifyUser('acct-hash-1')).status).toBe('identified');
    check();

    s.clock.now += 40 * DAY;
    s.adapter.setCustomerInfo(lapsedInfo('pro', s.clock.now));
    await s.service.refresh('expiry');
    expect(s.service.getSnapshot().plan).toBe('free');
    check();

    expect((await s.service.clearIdentity()).status).toBe('cleared');
    check();

    // The only rows these flows may write are the singleton identity and subscription rows.
    const rows = (table: string) =>
      (s.db.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect(rows('user_identity')).toBe(1);
    expect(rows('subscription_state')).toBe(1);
  });
});

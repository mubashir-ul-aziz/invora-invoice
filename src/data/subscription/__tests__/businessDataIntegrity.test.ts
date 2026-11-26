/**
 * Subscription and identity changes must never touch business data. These
 * run the real `Sqlite*` cache and identity repositories against a real
 * in-memory SQLite database built from the app's own schema, and compare
 * every business table's row count before and after each change.
 */
import { AccountService } from '@/data/account/AccountService';
import { FakeAuthService } from '@/data/auth/AuthService';
import { BUSINESS_TABLES, getTestDatabase } from '@/data/db/testSqliteDatabase';
import { SqliteUserIdentityRepository } from '@/data/identity/SqliteUserIdentityRepository';
import { IdentityService } from '@/data/identity/IdentityService';
import { nodeSha256Hex } from '@/lib/testing/nodeSha256';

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

describe('business data across Google Sign-In / Sign Out (real SQLite, full contents)', () => {
  beforeEach(() => {
    require('@/data/db/client').__resetDatabaseForTests();
  });

  /** Every row of every business table, column by column — not just counts — so any modification is caught. */
  function dumpBusinessTables(db: ReturnType<typeof getTestDatabase>): string {
    return JSON.stringify(
      BUSINESS_TABLES.map((table) => [table, db.sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
    );
  }

  it('sign-in, purchase, sign-out, sign-in again and a refused second account never change any business row', async () => {
    const s = setup();
    const identity = new IdentityService(new SqliteUserIdentityRepository(), () => 'local-uuid', () => s.clock.now, nodeSha256Hex);
    const auth = new FakeAuthService();
    const account = new AccountService(auth, identity, s.service);
    const before = dumpBusinessTables(s.db);
    const check = () => expect(dumpBusinessTables(s.db)).toBe(before);

    await identity.getOrCreateLocalUserId();
    await s.service.loadCached();
    await s.service.refresh('startup');
    check();

    auth.nextResult = { status: 'success', profile: { sub: '109876543210987654321', email: 'a@example.com', name: 'A', photoUrl: null } };
    expect((await account.ensureReadyForPurchase()).status).toBe('ready');
    check();

    s.adapter.onPurchase = () => activeInfo('business', s.clock.now);
    expect((await s.service.purchase('business', 'monthly')).status).toBe('success');
    check();

    expect((await account.signOut()).status).toBe('signed_out');
    check();

    expect((await account.signIn()).status).toBe('signed_in');
    expect(s.service.getSnapshot().plan).toBe('business');
    check();

    await account.signOut();
    auth.nextResult = { status: 'success', profile: { sub: '118223344556677889900', email: 'b@example.com', name: 'B', photoUrl: null } };
    // Another Google account is refused: it never gets this device's data.
    expect((await account.signIn()).status).toBe('different_account');
    check();

    // Still exactly one identity row and one subscription row: no duplicate profile or records were created.
    const rows = (table: string) =>
      (s.db.sqlite.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n;
    expect(rows('user_identity')).toBe(1);
    expect(rows('subscription_state')).toBe(1);
  });
});

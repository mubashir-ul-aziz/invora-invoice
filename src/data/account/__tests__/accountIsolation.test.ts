/**
 * Account isolation on one device, end to end over a real SQLite database
 * built from the app's own schema:
 *
 *  - the first Google account to sign in (A) owns the device's business data;
 *  - after A signs out, a different account (B) is refused at sign-in, so B
 *    never gets read or write access to A's invoices, customers, items,
 *    payments or business profile, and nothing is deleted;
 *  - A signs back in and has its data, writable again;
 *  - an app restart keeps all of this (the owner is stored in SQLite);
 *  - a guest who never signed in keeps full access.
 *
 * The business repositories are the real SQLite ones wrapped in the same
 * read-only guards `data/container.ts` hands to the app, and the guard reads
 * the lock from a real `accountStore`, as in the app.
 */
import { AccountService } from '@/data/account/AccountService';
import { FakeAuthService } from '@/data/auth/AuthService';
import { SqliteBusinessRepository } from '@/data/business/SqliteBusinessRepository';
import { SqliteCustomerRepository } from '@/data/customer/SqliteCustomerRepository';
import { BUSINESS_TABLES, getTestDatabase } from '@/data/db/testSqliteDatabase';
import { USER_IDENTITY_COLUMN_UPGRADES } from '@/data/db/schema';
import {
  guardBusinessRepository,
  guardCustomerRepository,
  guardInvoiceRepository,
  guardItemRepository,
  guardPaymentRepository,
} from '@/data/guard/businessWriteGuards';
import { SqliteUserIdentityRepository } from '@/data/identity/SqliteUserIdentityRepository';
import { IdentityService } from '@/data/identity/IdentityService';
import { SqliteInvoiceRepository } from '@/data/invoice/SqliteInvoiceRepository';
import { SqliteItemRepository } from '@/data/item/SqliteItemRepository';
import { SqlitePaymentRepository } from '@/data/payment/SqlitePaymentRepository';
import { FakeRevenueCatAdapter } from '@/data/subscription/FakeRevenueCatAdapter';
import { FakeConnectivityService } from '@/data/subscription/ConnectivityService';
import { FakeSubscriptionCacheSigner, InMemoryRawSubscriptionCacheStore } from '@/data/subscription/InMemorySubscriptionCache';
import { SignedSubscriptionCacheRepository } from '@/data/subscription/SignedSubscriptionCacheRepository';
import { SubscriptionCache } from '@/data/subscription/SubscriptionCache';
import { SubscriptionService } from '@/data/subscription/SubscriptionService';
import { START } from '@/data/subscription/testFixtures';
import { EMPTY_CUSTOMER_INPUT } from '@/domain/customer/types';
import type { GoogleProfile } from '@/domain/identity/types';
import { nodeSha256Hex } from '@/lib/testing/nodeSha256';
import { createAccountStore } from '@/state/accountStore';
import { ReadOnlyModeError, assertBusinessWritable, setBusinessReadOnlySource } from '@/state/businessWriteGuard';

jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

const ACCOUNT_A: GoogleProfile = { sub: '109876543210987654321', email: 'alice@example.com', name: 'Alice', photoUrl: null };
const ACCOUNT_B: GoogleProfile = { sub: '118223344556677889900', email: 'bob@example.com', name: 'Bob', photoUrl: null };

/**
 * One launch of the app: fresh service, store and repository instances over
 * the same on-device database, so calling it again simulates an app restart.
 */
function launchApp() {
  const db = getTestDatabase();
  const adapter = new FakeRevenueCatAdapter();
  adapter.storeKind = 'google_play';
  const subscription = new SubscriptionService(
    adapter,
    new SubscriptionCache(
      new SignedSubscriptionCacheRepository(new InMemoryRawSubscriptionCacheStore(), new FakeSubscriptionCacheSigner()),
    ),
    new FakeConnectivityService(true),
    () => START,
    () => undefined,
  );
  const identity = new IdentityService(new SqliteUserIdentityRepository(), () => 'local-uuid', () => START, nodeSha256Hex);
  const auth = new FakeAuthService();
  const service = new AccountService(auth, identity, subscription);
  const store = createAccountStore(() => service);
  restoreSource?.();
  restoreSource = setBusinessReadOnlySource(() => store.getState().readOnly);
  const repos = {
    business: guardBusinessRepository(new SqliteBusinessRepository(), assertBusinessWritable),
    customers: guardCustomerRepository(new SqliteCustomerRepository(), assertBusinessWritable),
    items: guardItemRepository(new SqliteItemRepository(), assertBusinessWritable),
    invoices: guardInvoiceRepository(new SqliteInvoiceRepository(), assertBusinessWritable),
    payments: guardPaymentRepository(new SqlitePaymentRepository(), assertBusinessWritable),
  };
  const signInAs = async (profile: GoogleProfile) => {
    auth.nextResult = { status: 'success', profile };
    return store.getState().signIn();
  };
  return { db, adapter, identity, auth, service, store, repos, signInAs };
}

/** Every row of every business table, column by column. */
function dumpBusinessTables(): string {
  const { sqlite } = getTestDatabase();
  return JSON.stringify(BUSINESS_TABLES.map((table) => [table, sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]));
}

/** Every write a signed-out or foreign session might try. Each must be refused. */
function attemptEveryWrite(repos: ReturnType<typeof launchApp>['repos']) {
  return [
    repos.customers.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Intruder Ltd' }),
    repos.customers.update('c1', { ...EMPTY_CUSTOMER_INPUT, name: 'Renamed' }),
    repos.customers.delete('c1'),
    repos.items.delete('i1'),
    repos.invoices.cancel('inv1'),
    repos.invoices.delete('inv2'),
    repos.payments.delete('p1'),
    repos.business.reserveNextInvoiceNumber(),
  ];
}

let restoreSource: (() => void) | undefined;

beforeEach(() => {
  require('@/data/db/client').__resetDatabaseForTests();
});

afterEach(() => {
  restoreSource?.();
  restoreSource = undefined;
});

describe('account isolation on a shared device (real SQLite)', () => {
  it("A's data is never available to B, and is all still there when A signs back in", async () => {
    let app = launchApp();
    app.db.seedBusinessData();
    await app.store.getState().init();

    // Account A signs in (claiming the device's data) and creates more records.
    expect((await app.signInAs(ACCOUNT_A)).status).toBe('signed_in');
    const created = await app.repos.customers.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Customer of A' });
    const dataOfA = dumpBusinessTables();

    // A signs out: nothing is deleted, the data turns read-only.
    expect((await app.store.getState().signOut()).status).toBe('signed_out');
    expect(app.store.getState().readOnly).toBe(true);
    expect(dumpBusinessTables()).toBe(dataOfA);

    // B tries to sign in on the same phone: refused, nothing linked, still read-only.
    const outcome = await app.signInAs(ACCOUNT_B);
    expect(outcome).toEqual({ status: 'different_account', ownerEmailHint: 'a••••@example.com' });
    expect(app.store.getState()).toMatchObject({ signedIn: false, readOnly: true, profile: null });
    expect(app.adapter.calls.logIn).not.toContain(await app.identity.appUserIdForSubject(ACCOUNT_B.sub));

    // No write path is open to B.
    for (const attempt of attemptEveryWrite(app.repos)) {
      await expect(attempt).rejects.toBeInstanceOf(ReadOnlyModeError);
    }
    expect(dumpBusinessTables()).toBe(dataOfA);

    // App restart: the owner and the lock come back from SQLite.
    app = launchApp();
    await app.store.getState().init();
    expect(app.store.getState()).toMatchObject({ signedIn: false, readOnly: true, ownerEmailHint: 'a••••@example.com' });
    expect((await app.signInAs(ACCOUNT_B)).status).toBe('different_account');
    await expect(app.repos.customers.delete(created.id)).rejects.toBeInstanceOf(ReadOnlyModeError);
    expect(dumpBusinessTables()).toBe(dataOfA);

    // A signs back in: same data, writable again.
    expect((await app.signInAs(ACCOUNT_A)).status).toBe('signed_in');
    expect(app.store.getState()).toMatchObject({ signedIn: true, readOnly: false });
    expect(dumpBusinessTables()).toBe(dataOfA);
    expect((await app.repos.customers.getById(created.id))?.name).toBe('Customer of A');
    await app.repos.customers.update(created.id, { ...EMPTY_CUSTOMER_INPUT, name: 'Edited by A' });
    expect((await app.repos.customers.getById(created.id))?.name).toBe('Edited by A');
  });

  it('after a restart, B signing in through the purchase gate is refused too, so no purchase starts under B', async () => {
    let app = launchApp();
    app.db.seedBusinessData();
    await app.store.getState().init();
    await app.signInAs(ACCOUNT_A);
    await app.store.getState().signOut();

    app = launchApp();
    await app.store.getState().init();
    app.auth.nextResult = { status: 'success', profile: ACCOUNT_B };
    const gate = await app.store.getState().ensureReadyForPurchase();

    expect(gate).toMatchObject({ status: 'sign_in_failed', message: expect.stringContaining('a••••@example.com') });
    expect(app.store.getState()).toMatchObject({ signedIn: false, readOnly: true });
    expect(app.adapter.calls.logIn).toEqual([]);
  });

  it('guest mode (never signed in): full access, never read-only, across restarts', async () => {
    let app = launchApp();
    await app.store.getState().init();
    expect(app.store.getState()).toMatchObject({ signedIn: false, readOnly: false });

    const customer = await app.repos.customers.create({ ...EMPTY_CUSTOMER_INPUT, name: 'Guest customer' });

    app = launchApp();
    await app.store.getState().init();
    expect(app.store.getState().readOnly).toBe(false);
    await app.repos.customers.update(customer.id, { ...EMPTY_CUSTOMER_INPUT, name: 'Still a guest' });
    expect((await app.repos.customers.getById(customer.id))?.name).toBe('Still a guest');
  });

  it("a guest's existing data goes with the first account that signs in, and stays that account's", async () => {
    const app = launchApp();
    app.db.seedBusinessData();
    await app.store.getState().init();
    const guestData = dumpBusinessTables();

    expect((await app.signInAs(ACCOUNT_B)).status).toBe('signed_in');
    expect(dumpBusinessTables()).toBe(guestData);
    await app.store.getState().signOut();

    expect((await app.signInAs(ACCOUNT_A)).status).toBe('different_account');
    expect(dumpBusinessTables()).toBe(guestData);
  });
});

describe('existing installations (upgrade)', () => {
  it('an install from before this change keeps its owner and identity row; the new column is added without losing data', async () => {
    const { sqlite } = getTestDatabase();
    // The user_identity table as it shipped, with A signed out, before `owner_email_hint` existed.
    sqlite.exec(`
      DROP TABLE user_identity;
      CREATE TABLE user_identity (
        id TEXT PRIMARY KEY NOT NULL, local_user_id TEXT NOT NULL, google_user_id TEXT, email TEXT, display_name TEXT,
        auth_provider TEXT NOT NULL DEFAULT 'local', account_type TEXT NOT NULL DEFAULT 'guest',
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      INSERT INTO user_identity VALUES ('default', 'old-local-id', '${ACCOUNT_A.sub}', NULL, NULL, 'local', 'guest', 1, 2);
    `);
    getTestDatabase().seedBusinessData();
    const before = dumpBusinessTables();

    // The same additive step `ensureUserIdentityColumns()` runs at startup.
    const columns = new Set((sqlite.prepare('PRAGMA table_info(user_identity)').all() as { name: string }[]).map((c) => c.name));
    for (const { column, definition } of USER_IDENTITY_COLUMN_UPGRADES) {
      if (!columns.has(column)) sqlite.exec(`ALTER TABLE user_identity ADD COLUMN ${column} ${definition};`);
    }

    const app = launchApp();
    await app.store.getState().init();
    expect(await new SqliteUserIdentityRepository().read()).toMatchObject({
      localUserId: 'old-local-id',
      googleUserId: ACCOUNT_A.sub,
      ownerEmailHint: null,
      createdAt: 1,
    });
    expect(app.store.getState()).toMatchObject({ readOnly: true, ownerEmailHint: null });

    expect(await app.signInAs(ACCOUNT_B)).toEqual({ status: 'different_account', ownerEmailHint: null });
    expect((await app.signInAs(ACCOUNT_A)).status).toBe('signed_in');
    expect(app.store.getState().ownerEmailHint).toBe('a••••@example.com');
    expect(dumpBusinessTables()).toBe(before);
  });
});

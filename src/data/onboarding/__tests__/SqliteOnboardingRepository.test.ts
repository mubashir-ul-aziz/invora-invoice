jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { SqliteOnboardingRepository } from '../SqliteOnboardingRepository';

const T = 1_760_000_000_000;

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('SqliteOnboardingRepository (real SQLite)', () => {
  it('is pending on a brand-new install, and completed once marked', async () => {
    const repo = new SqliteOnboardingRepository();
    expect(await repo.isCompleted()).toBe(false);
    await repo.markCompleted();
    expect(await repo.isCompleted()).toBe(true);
  });

  it('keeps existing app settings when marking completed', async () => {
    const { sqlite } = getTestDatabase();
    sqlite.exec(`INSERT INTO app_settings (id, app_lock_enabled, created_at, updated_at) VALUES ('default', 1, ${T}, ${T})`);
    await new SqliteOnboardingRepository().markCompleted();
    const row = sqlite.prepare('SELECT app_lock_enabled AS lock, onboarding_completed_at AS done FROM app_settings').get() as {
      lock: number;
      done: number | null;
    };
    expect(row.lock).toBe(1);
    expect(row.done).not.toBeNull();
  });

  it.each([
    ['business', `INSERT INTO business (id, share_slug, created_at, updated_at) VALUES ('default', 'acme', ${T}, ${T})`],
    ['customer', `INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'Client', ${T}, ${T})`],
    ['item', `INSERT INTO item (id, name, created_at, updated_at) VALUES ('i1', 'Item', ${T}, ${T})`],
  ])('treats an updated install with existing %s data as completed', async (_name, sql) => {
    const { sqlite } = getTestDatabase();
    sqlite.exec(sql);
    expect(await new SqliteOnboardingRepository().isCompleted()).toBe(true);
    const row = sqlite.prepare('SELECT onboarding_completed_at AS done FROM app_settings').get() as { done: number | null };
    expect(row.done).not.toBeNull();
  });
});

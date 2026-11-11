jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { SqliteThemeRepository } from '../SqliteThemeRepository';

const T = 1_760_000_000_000;

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('SqliteThemeRepository (real SQLite)', () => {
  it('has no preference on a fresh install, then saves and reads it back', async () => {
    const repo = new SqliteThemeRepository();
    expect(await repo.getPreference()).toBeNull();
    await repo.savePreference('dark');
    expect(await repo.getPreference()).toBe('dark');
    await repo.savePreference('system');
    expect(await repo.getPreference()).toBe('system');
  });

  it('keeps the other device settings untouched', async () => {
    const { sqlite } = getTestDatabase();
    sqlite.exec(`INSERT INTO app_settings (id, app_lock_enabled, created_at, updated_at) VALUES ('default', 1, ${T}, ${T})`);
    await new SqliteThemeRepository().savePreference('light');
    const row = sqlite.prepare('SELECT app_lock_enabled AS lock, theme_preference AS theme FROM app_settings').get() as {
      lock: number;
      theme: string;
    };
    expect(row).toEqual({ lock: 1, theme: 'light' });
  });

  it('ignores an unknown stored value', async () => {
    const { sqlite } = getTestDatabase();
    sqlite.exec(`INSERT INTO app_settings (id, theme_preference, created_at, updated_at) VALUES ('default', 'sepia', ${T}, ${T})`);
    expect(await new SqliteThemeRepository().getPreference()).toBeNull();
  });
});

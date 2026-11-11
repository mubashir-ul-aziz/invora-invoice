jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { SqliteReviewRepository } from '../SqliteReviewRepository';

const T = 1_760_000_000_000;

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('SqliteReviewRepository (real SQLite)', () => {
  it('starts empty, counts shares and remembers the prompt', async () => {
    const repo = new SqliteReviewRepository();
    expect(await repo.getState()).toEqual({ shareCount: 0, promptedAt: null });
    await repo.recordShare();
    expect(await repo.recordShare()).toEqual({ shareCount: 2, promptedAt: null });
    await repo.markPrompted();
    expect((await repo.getState()).promptedAt).not.toBeNull();
  });

  it('leaves the other app settings untouched', async () => {
    const { sqlite } = getTestDatabase();
    sqlite.exec(`INSERT INTO app_settings (id, auto_backup_enabled, created_at, updated_at) VALUES ('default', 1, ${T}, ${T})`);
    await new SqliteReviewRepository().recordShare();
    const row = sqlite.prepare('SELECT auto_backup_enabled AS auto, review_share_count AS shares FROM app_settings').get() as {
      auto: number;
      shares: number;
    };
    expect(row).toEqual({ auto: 1, shares: 1 });
  });
});

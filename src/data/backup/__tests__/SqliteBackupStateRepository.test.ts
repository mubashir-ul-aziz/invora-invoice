jest.mock('@/data/db/client', () => require('@/data/db/testSqliteDatabase').mockDbClientModule());

import { __resetDatabaseForTests } from '@/data/db/client';
import { getTestDatabase } from '@/data/db/testSqliteDatabase';

import { SqliteBackupStateRepository } from '../SqliteBackupStateRepository';

const T = 1_760_000_000_000;

function revision(): number {
  return (getTestDatabase().sqlite.prepare("SELECT data_revision AS r FROM backup_state WHERE id = 'default'").get() as { r: number }).r;
}

beforeEach(() => {
  __resetDatabaseForTests();
});

describe('backup_state triggers (real SQLite)', () => {
  it('starts with a clean row', async () => {
    const state = await new SqliteBackupStateRepository().get();
    expect(state).toMatchObject({ dataRevision: 0, backedUpRevision: 0, lastChangedAt: null });
  });

  it('bumps the revision on insert, update and delete of every backed-up table', () => {
    const { sqlite } = getTestDatabase();
    const steps = [
      `INSERT INTO business (id, share_slug, created_at, updated_at) VALUES ('default', 'acme', ${T}, ${T})`,
      `INSERT INTO social_link (id, business_id, platform, value) VALUES ('s1', 'default', 'whatsapp', '1')`,
      `INSERT INTO item (id, name, created_at, updated_at) VALUES ('i1', 'Item', ${T}, ${T})`,
      `INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c1', 'Client', ${T}, ${T})`,
      `INSERT INTO invoice (id, invoice_number, customer_id, customer_name, invoice_type, issue_date, created_at, updated_at) VALUES ('inv1', 'INV-1', 'c1', 'Client', 'general', '2026-11-01', ${T}, ${T})`,
      `INSERT INTO invoice_item (id, invoice_id, item_name, unit_price, subtotal, discount_amount, tax_amount, line_total) VALUES ('l1', 'inv1', 'Item', 1, 1, 0, 0, 1)`,
      `INSERT INTO payment (id, invoice_id, invoice_number, customer_id, customer_name, amount, payment_date, method, created_at, updated_at) VALUES ('p1', 'inv1', 'INV-1', 'c1', 'Client', 1, '2026-11-02', 'cash', ${T}, ${T})`,
      `UPDATE customer SET name = 'Renamed' WHERE id = 'c1'`,
      `UPDATE business SET logo_uri = 'file:///logo.png' WHERE id = 'default'`,
      `DELETE FROM payment WHERE id = 'p1'`,
    ];
    let expected = revision();
    for (const statement of steps) {
      sqlite.exec(statement);
      expected += 1;
      expect(revision()).toBe(expected);
    }
    const lastChangedAt = (sqlite.prepare("SELECT last_changed_at AS t FROM backup_state").get() as { t: number }).t;
    expect(Math.abs(lastChangedAt - Date.now())).toBeLessThan(60_000);
  });

  it('does not count a rolled-back write', () => {
    const { sqlite } = getTestDatabase();
    const before = revision();
    sqlite.exec('BEGIN');
    sqlite.exec(`INSERT INTO customer (id, name, created_at, updated_at) VALUES ('c9', 'Gone', ${T}, ${T})`);
    sqlite.exec('ROLLBACK');
    expect(revision()).toBe(before);
  });

  it('ignores device-only tables (settings, history)', () => {
    const { sqlite } = getTestDatabase();
    const before = revision();
    sqlite.exec(`INSERT INTO app_settings (id, created_at, updated_at) VALUES ('default', ${T}, ${T})`);
    sqlite.exec(`INSERT INTO backup_log (id, direction, trigger, status, started_at) VALUES ('b1', 'backup', 'manual', 'success', ${T})`);
    expect(revision()).toBe(before);
  });
});

describe('SqliteBackupStateRepository', () => {
  it('markBackedUp never moves the backed-up revision backwards', async () => {
    const repo = new SqliteBackupStateRepository();
    await repo.markBackedUp({ revision: 5, contentHash: 'h5', accountId: 'a' });
    await repo.markBackedUp({ revision: 3, contentHash: 'h3', accountId: 'a' });

    await expect(repo.get()).resolves.toMatchObject({ backedUpRevision: 5, lastUploadedHash: 'h3' });
  });

  it('records failures, then clears them on success', async () => {
    const repo = new SqliteBackupStateRepository();
    await repo.recordFailure({ nextAttemptAt: 123, blockedReason: null });
    const failed = await repo.recordFailure({ nextAttemptAt: 456, blockedReason: 'quota' });
    expect(failed).toMatchObject({ consecutiveFailures: 2, nextAttemptAt: 456, blockedReason: 'quota' });

    await repo.markBackedUp({ revision: 1, contentHash: 'h', accountId: 'a' });
    await expect(repo.get()).resolves.toMatchObject({ consecutiveFailures: 0, nextAttemptAt: null, blockedReason: null });
  });

  it('resetUploadState forgets the uploaded hash and account but keeps revisions', async () => {
    const repo = new SqliteBackupStateRepository();
    await repo.markBackedUp({ revision: 2, contentHash: 'h', accountId: 'a' });
    await repo.resetUploadState();

    await expect(repo.get()).resolves.toMatchObject({ backedUpRevision: 2, lastUploadedHash: null, lastUploadedAccount: null });
  });

  it('creates one stable install id', async () => {
    const repo = new SqliteBackupStateRepository();
    const first = await repo.getInstallId();
    await expect(repo.getInstallId()).resolves.toBe(first);
    expect(first).toMatch(/^install_/);
  });
});

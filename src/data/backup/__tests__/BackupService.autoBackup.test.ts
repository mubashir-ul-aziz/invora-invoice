import { realisticBackupTables } from '@/domain/backup/testFixtures';
import { BACKUP_FORMAT_VERSION } from '@/domain/backup/types';
import { validateBackupPayload } from '@/domain/backup/validation';

import { BACKUP_LOG_MAX_ROWS } from '../BackupService';
import type { ContentHasher } from '../ContentHasher';
import { DriveUnavailableError, OfflineError } from '../googleDrive/GoogleDriveBackupService';
import { createBackupHarness } from '../testHarness';

async function signedIn(opts: { hasher?: ContentHasher } = {}) {
  const harness = createBackupHarness({ seed: realisticBackupTables(), hasher: opts.hasher });
  await harness.driveService.signIn();
  return harness;
}

describe('BackupService — upload metadata and state', () => {
  it('tags the Drive file, records the account, and marks the snapshot revision as backed up', async () => {
    const h = await signedIn();
    h.stateRepository.recordChange();
    h.stateRepository.recordChange();

    const entry = await h.backupService.backupNow('manual');

    expect(entry).toMatchObject({ status: 'success', accountId: 'google-sub-owner' });
    const [file] = await h.driveService.listBackups();
    expect(file.appProperties).toMatchObject({ app: 'metriqo-invoice', kind: 'manual', formatVersion: '2', installId: 'install_test' });
    expect(file.appProperties?.contentHash).toBeTruthy();
    await expect(h.stateRepository.get()).resolves.toMatchObject({ backedUpRevision: 2, lastUploadedAccount: 'google-sub-owner' });
  });

  it('keeps the file format unchanged: the upload is a plain version-2 backup that validates and round-trips', async () => {
    const h = await signedIn();
    const entry = await h.backupService.backupNow('manual');

    const raw = await h.driveService.downloadBackup(entry.remoteFileId as string);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(['app', 'appVersion', 'assets', 'checksum', 'createdAt', 'formatVersion', 'tables']);
    const payload = validateBackupPayload(raw);
    expect(payload.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(payload.tables.invoices).toHaveLength(realisticBackupTables().invoices.length);
  });

  it('the same data always produces the same content hash', async () => {
    const h = await signedIn();
    const a = await h.payloads.create(1);
    const b = await h.payloads.create(999);
    expect(a.contentHash).toBe(b.contentHash);
    expect(a.content).not.toBe(b.content); // createdAt differs, the fingerprint doesn't
  });
});

describe('BackupService — upload verification', () => {
  it('discards an upload whose size does not match and does not mark anything backed up', async () => {
    const h = await signedIn();
    h.stateRepository.recordChange();
    h.driveService.corruptNextUpload = true;

    const entry = await h.backupService.backupNow('manual');

    expect(entry.status).toBe('failure');
    expect(entry.errorMessage).toMatch(/didn't store the backup correctly/);
    await expect(h.driveService.listBackups()).resolves.toEqual([]);
    await expect(h.stateRepository.get()).resolves.toMatchObject({ backedUpRevision: 0, lastUploadedHash: null });
  });

  it('discards an upload whose MD5 differs from the local one', async () => {
    const hasher: ContentHasher = { fingerprint: async (c) => `fp${c.length}`, md5: async () => 'aaaa' };
    const h = await signedIn({ hasher });
    h.driveService.reportedMd5 = 'bbbb';

    await expect(h.backupService.backupNow('manual')).resolves.toMatchObject({ status: 'failure' });
    await expect(h.driveService.listBackups()).resolves.toEqual([]);
  });

  it('accepts an upload whose MD5 matches', async () => {
    const hasher: ContentHasher = { fingerprint: async (c) => `fp${c.length}`, md5: async () => 'ABCD' };
    const h = await signedIn({ hasher });
    h.driveService.reportedMd5 = 'abcd';

    await expect(h.backupService.backupNow('manual')).resolves.toMatchObject({ status: 'success' });
  });
});

describe('BackupService — retention', () => {
  it("never deletes another install's backups on the same Google account", async () => {
    const h = await signedIn();
    const theirs = Array.from({ length: 12 }, (_, i) =>
      h.driveService.seedFile('{}', `metriqo-backup-other-${i}.json`, {
        createdAt: new Date(Date.parse('2025-01-01T00:00:00.000Z') + i).toISOString(),
        appProperties: { app: 'metriqo-invoice', installId: 'install_other_phone' },
      }),
    );

    for (let i = 0; i < 15; i += 1) {
      await h.backupService.backupNow('manual');
    }

    const remaining = await h.driveService.listBackups();
    const remainingIds = new Set(remaining.map((f) => f.id));
    theirs.forEach((file) => expect(remainingIds.has(file.id)).toBe(true));
    const mine = remaining.filter((f) => f.appProperties?.installId === 'install_test');
    expect(mine.length).toBeGreaterThanOrEqual(5);
    expect(mine.length).toBeLessThan(15);
  });

  it('a failed upload never deletes an existing backup', async () => {
    const h = await signedIn();
    await h.backupService.backupNow('manual');
    h.driveService.nextUploadError = new DriveUnavailableError('down', { status: 503 });

    await h.backupService.backupNow('manual');

    await expect(h.driveService.listBackups()).resolves.toHaveLength(1);
  });

  it('prunes the device history beyond the cap, keeping rows that point at local files', async () => {
    const h = await signedIn();
    const local = await h.localBackupService.exportBackup();
    for (let i = 0; i < BACKUP_LOG_MAX_ROWS + 5; i += 1) {
      await h.logRepository.add({
        direction: 'backup',
        trigger: 'automatic',
        status: 'failure',
        destination: 'google_drive',
        startedAt: new Date(Date.parse('2026-12-01T00:00:00.000Z') + i * 1000).toISOString(),
        finishedAt: null,
        formatVersion: null,
        sizeBytes: null,
        counts: null,
        errorMessage: 'x',
      });
    }

    await h.backupService.backupNow('manual');

    const rows = await h.logRepository.list();
    expect(rows.length).toBe(BACKUP_LOG_MAX_ROWS + 1);
    expect(rows.some((row) => row.id === local.id)).toBe(true);
  });
});

describe('BackupService.runAutomatic', () => {
  it('skips the upload when this account already has identical content', async () => {
    const h = await signedIn();
    await expect(h.backupService.runAutomatic()).resolves.toMatchObject({ status: 'success' });
    h.stateRepository.recordChange();

    await expect(h.backupService.runAutomatic()).resolves.toEqual({ status: 'unchanged' });

    expect(h.driveService.uploadCount).toBe(1);
    const state = await h.stateRepository.get();
    expect(state.backedUpRevision).toBe(state.dataRevision);
  });

  it('reports busy (without waiting) while a restore holds the lock', async () => {
    const h = await signedIn();
    let release: () => void = () => undefined;
    const restoring = h.lock.run('restore', () => new Promise<void>((resolve) => (release = resolve)));

    await expect(h.backupService.runAutomatic()).resolves.toEqual({ status: 'busy' });
    release();
    await restoring;
  });

  it('an offline attempt leaves no history row and does not touch the last-attempt status', async () => {
    const h = await signedIn();
    h.driveService.nextUploadError = new OfflineError();

    const result = await h.backupService.runAutomatic();

    expect(result).toMatchObject({ status: 'failure', entry: null });
    await expect(h.logRepository.list()).resolves.toEqual([]);
    await expect(h.settingsRepository.getSettings()).resolves.toMatchObject({ lastBackupStatus: null });
  });

  it('a repeated (quiet) retryable failure updates the status but adds no history row', async () => {
    const h = await signedIn();
    h.driveService.nextUploadError = new DriveUnavailableError('down', { status: 503 });

    await h.backupService.runAutomatic({ logFailure: false });

    await expect(h.logRepository.list()).resolves.toEqual([]);
    await expect(h.settingsRepository.getSettings()).resolves.toMatchObject({ lastBackupStatus: 'failure', lastBackupError: 'down' });
  });

  it('a full Drive is always logged, even when quiet', async () => {
    const h = await signedIn();
    h.driveService.nextUploadError = new DriveUnavailableError('full', { status: 403, reason: 'storageQuotaExceeded' });

    await h.backupService.runAutomatic({ logFailure: false });

    await expect(h.logRepository.list()).resolves.toHaveLength(1);
  });
});

describe('Backup and restore never overlap', () => {
  it('a restore waits for a running Drive backup, and the backup contains the pre-restore data', async () => {
    const h = await signedIn();
    const order: string[] = [];
    let releaseUpload: () => void = () => undefined;
    h.driveService.onUpload = () =>
      new Promise<void>((resolve) => {
        order.push('upload:start');
        releaseUpload = () => {
          order.push('upload:end');
          resolve();
        };
      });

    const exported = await h.localBackupService.exportBackup();
    const prepared = await h.restoreService.prepare({ kind: 'local', entry: exported });
    h.backupRepository.replaceForTest({ ...realisticBackupTables(), payments: [] });

    const backup = h.backupService.backupNow('manual');
    await new Promise((r) => setTimeout(r, 0));
    const restore = h.restoreService.restore(prepared).then((result) => {
      order.push('restore:done');
      return result;
    });
    await new Promise((r) => setTimeout(r, 0));
    expect(order).toEqual(['upload:start']);

    releaseUpload();
    const [entry, restored] = await Promise.all([backup, restore]);

    expect(order).toEqual(['upload:start', 'upload:end', 'restore:done']);
    expect(restored.entry.status).toBe('success');
    const uploaded = validateBackupPayload(await h.driveService.downloadBackup(entry.remoteFileId as string));
    expect(uploaded.tables.payments).toEqual([]); // the state at backup time, not the restored one
    await expect(h.backupRepository.exportAll()).resolves.toEqual(realisticBackupTables());
  });

  it('export works without Google Drive and waits for a running restore', async () => {
    const h = createBackupHarness({ seed: realisticBackupTables() });
    const first = await h.localBackupService.exportBackup();
    const prepared = await h.restoreService.prepare({ kind: 'local', entry: first });

    const [restored, exported] = await Promise.all([h.restoreService.restore(prepared), h.localBackupService.exportBackup()]);

    expect(restored.entry.status).toBe('success');
    expect(exported.status).toBe('success');
    expect(await h.driveService.isSignedIn()).toBe(false);
  });
});

/**
 * Backup restore and backup deletion while business data is read-only (after
 * Sign Out). A restore replaces every business table and backups are copies
 * of the business data, so neither may run from a signed-out device. This
 * covers the store entry points (local file, Google Drive and cloud restore)
 * and the repository backstop for a restore that skips the stores.
 */
import { BackupPayloadService } from '@/data/backup/BackupPayloadService';
import { InMemoryBackupLogRepository } from '@/data/backup/InMemoryBackupLogRepository';
import { InMemoryBackupRepository } from '@/data/backup/InMemoryBackupRepository';
import { InMemoryBackupAssetStore } from '@/data/backup/files/InMemoryBackupAssetStore';
import { createBackupHarness } from '@/data/backup/testHarness';
import { CloudBackupService } from '@/data/cloudBackup/CloudBackupService';
import { FakeCloudBackupApi } from '@/data/cloudBackup/FakeCloudBackupApi';
import { InMemoryCloudBackupSettingsRepository } from '@/data/cloudBackup/InMemoryCloudBackupSettingsRepository';
import { FakeBackupEncryptionService } from '@/data/cloudBackup/encryption/FakeBackupEncryptionService';
import { guardBackupRepository } from '@/data/guard/businessWriteGuards';
import { PlaceholderCloudUpgradeService } from '@/data/subscription/PlaceholderCloudUpgradeService';
import { realisticBackupTables } from '@/domain/backup/testFixtures';

import { createBackupStore } from '../backupStore';
import { ReadOnlyModeError, assertBusinessWritable, setBusinessReadOnlySource } from '../businessWriteGuard';
import { createCloudBackupStore } from '../cloudBackupStore';

let locked = false;
let restoreSource: () => void;

beforeEach(() => {
  locked = false;
  restoreSource = setBusinessReadOnlySource(() => locked);
});

afterEach(() => {
  restoreSource();
});

function makeBackupStore() {
  const harness = createBackupHarness({ seed: realisticBackupTables() });
  harness.connectivity.setOnline(true);
  const store = createBackupStore({
    backupService: harness.backupService,
    localBackupService: harness.localBackupService,
    restoreService: harness.restoreService,
    exchange: harness.exchange,
    driveService: harness.driveService,
    settingsRepository: harness.settingsRepository,
    logRepository: harness.logRepository,
    stateRepository: harness.stateRepository,
    scheduler: harness.scheduler,
    onRestored: jest.fn(async () => undefined),
  });
  return { ...harness, store };
}

async function exportedContent() {
  const source = createBackupHarness({ seed: realisticBackupTables() });
  const entry = await source.localBackupService.exportBackup();
  return source.files.files.get(entry.fileUri!)!;
}

describe('backup restore and deletion while read-only', () => {
  it('confirmRestore() is refused before anything is restored', async () => {
    const { store, exchange, backupRepository } = makeBackupStore();
    const content = await exportedContent();
    exchange.nextPick = { uri: 'file:///b.json', name: 'b.json', sizeBytes: content.length, content };
    await store.getState().importBackup();
    locked = true;

    await expect(store.getState().confirmRestore()).rejects.toBeInstanceOf(ReadOnlyModeError);
    expect(backupRepository.restoreCalls).toBe(0);
  });

  it('deleteItem() is refused and the backup file is kept', async () => {
    const { store, files } = makeBackupStore();
    await store.getState().exportBackup();
    locked = true;

    await expect(store.getState().deleteItem(store.getState().items[0])).rejects.toBeInstanceOf(ReadOnlyModeError);
    expect(files.files.size).toBe(1);
    expect(store.getState().items).toHaveLength(1);
  });

  it('cloud restore() is refused before anything is restored', async () => {
    const backupRepository = new InMemoryBackupRepository(realisticBackupTables());
    const logRepository = new InMemoryBackupLogRepository();
    const settingsRepository = new InMemoryCloudBackupSettingsRepository();
    const api = new FakeCloudBackupApi();
    const cloudBackupService = new CloudBackupService(
      new BackupPayloadService(backupRepository, new InMemoryBackupAssetStore(), '1.0.0'),
      logRepository,
      settingsRepository,
      api,
      new FakeBackupEncryptionService(),
    );
    const store = createCloudBackupStore({
      cloudBackupService,
      settingsRepository,
      logRepository,
      upgradeService: new PlaceholderCloudUpgradeService(),
    });
    await store.getState().setCloudBackupEnabled(true);
    await store.getState().backupNow();
    const [remote] = await api.listBackups();
    locked = true;

    await expect(store.getState().restore(remote.id)).rejects.toBeInstanceOf(ReadOnlyModeError);
    expect(backupRepository.restoreCalls).toBe(0);
  });

  it('a restore that skips the stores is refused by the guarded backup repository and leaves the data as it was', async () => {
    const raw = new InMemoryBackupRepository(realisticBackupTables());
    const before = await raw.exportAll();
    const guarded = guardBackupRepository(raw, assertBusinessWritable);
    locked = true;

    await expect(guarded.restoreAll(before)).rejects.toBeInstanceOf(ReadOnlyModeError);
    expect(raw.restoreCalls).toBe(0);
    await expect(guarded.exportAll()).resolves.toEqual(before); // backing up (reading) still works
  });

  it('restore still works normally when writable (signed in, or a guest who never signed in)', async () => {
    const { store, exchange, backupRepository } = makeBackupStore();
    const content = await exportedContent();
    exchange.nextPick = { uri: 'file:///b.json', name: 'b.json', sizeBytes: content.length, content };
    await store.getState().importBackup();

    const result = await store.getState().confirmRestore();

    expect(result?.entry.status).toBe('success');
    expect(backupRepository.restoreCalls).toBe(1);
  });
});

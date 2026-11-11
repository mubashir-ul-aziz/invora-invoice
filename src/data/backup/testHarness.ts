import type { BackupTables } from '@/domain/backup/types';

import { FakeConnectivityService } from '../subscription/ConnectivityService';
import { AutoBackupScheduler } from './AutoBackupScheduler';
import { BackupOperationLock } from './BackupOperationLock';
import { BackupPayloadService } from './BackupPayloadService';
import { BackupRestoreService } from './BackupRestoreService';
import { BackupService } from './BackupService';
import type { ContentHasher } from './ContentHasher';
import { FakeBackupFileExchange } from './files/FakeBackupFileExchange';
import { InMemoryBackupAssetStore } from './files/InMemoryBackupAssetStore';
import { InMemoryLocalBackupFileStore } from './files/InMemoryLocalBackupFileStore';
import { FakeGoogleDriveBackupService } from './googleDrive/FakeGoogleDriveBackupService';
import { InMemoryBackupLogRepository } from './InMemoryBackupLogRepository';
import { InMemoryBackupRepository } from './InMemoryBackupRepository';
import { InMemoryBackupSettingsRepository } from './InMemoryBackupSettingsRepository';
import { InMemoryBackupStateRepository } from './InMemoryBackupStateRepository';
import { LocalBackupService } from './LocalBackupService';

/**
 * Test-only: every backup service wired to in-memory/fake storage, the same
 * way `data/container.ts` wires the real ones — so tests exercise the real
 * orchestration end to end without a device. `backupRepository` reports the
 * state repository's revision and bumps it on restore, standing in for the
 * SQLite `backup_dirty_*` triggers.
 */
export function createBackupHarness(opts: { seed?: BackupTables; clock?: () => number; hasher?: ContentHasher } = {}) {
  const clock = opts.clock ?? Date.now;
  const stateRepository = new InMemoryBackupStateRepository(clock);
  const backupRepository = new InMemoryBackupRepository(opts.seed, {
    revision: () => stateRepository.currentRevision(),
    onChange: () => stateRepository.recordChange(),
  });
  const lock = new BackupOperationLock();
  const assets = new InMemoryBackupAssetStore();
  const files = new InMemoryLocalBackupFileStore();
  const exchange = new FakeBackupFileExchange();
  const logRepository = new InMemoryBackupLogRepository();
  const settingsRepository = new InMemoryBackupSettingsRepository();
  const driveService = new FakeGoogleDriveBackupService();
  const payloads = new BackupPayloadService(backupRepository, assets, '1.0.0', clock, opts.hasher);
  const backupService = new BackupService(payloads, logRepository, settingsRepository, driveService, stateRepository, lock, clock);
  const localBackupService = new LocalBackupService(payloads, files, logRepository, lock, clock);
  const restoreService = new BackupRestoreService(payloads, localBackupService, backupService, exchange, logRepository, lock, clock);
  const connectivity = new FakeConnectivityService(true);
  /** Timers never fire on their own here, so nothing outlives a test; scheduler-timing tests build their own scheduler. */
  const scheduler = new AutoBackupScheduler({
    backupService,
    stateRepository,
    settingsRepository,
    driveService,
    connectivity,
    lock,
    now: clock,
    timers: { setTimeout: () => 0, clearTimeout: () => undefined },
  });
  return {
    connectivity,
    scheduler,
    backupRepository,
    stateRepository,
    lock,
    assets,
    files,
    exchange,
    logRepository,
    settingsRepository,
    driveService,
    payloads,
    backupService,
    localBackupService,
    restoreService,
  };
}

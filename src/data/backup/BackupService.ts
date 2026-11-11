import { backupFileName } from '@/domain/backup/formatting';
import { selectBackupsToDelete } from '@/domain/backup/retention';
import { classifyBackupFailure } from '@/domain/backup/retryPolicy';
import {
  DRIVE_APP_PROPERTY_APP,
  type BackupLogEntry,
  type BackupTrigger,
  type DriveBackupFile,
} from '@/domain/backup/types';

import type { BackupLogRepository } from './BackupLogRepository';
import type { BackupOperationLock } from './BackupOperationLock';
import type { BackupPayloadService, CreatedBackup } from './BackupPayloadService';
import type { BackupSettingsRepository } from './BackupSettingsRepository';
import type { BackupStateRepository } from './BackupStateRepository';
import { DriveUnavailableError, NotSignedInError, type GoogleDriveBackupService } from './googleDrive/GoogleDriveBackupService';

function errorMessageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** History rows kept on the device; older rows without a local file are pruned after each Drive backup. */
export const BACKUP_LOG_MAX_ROWS = 200;

/** Outcome of one automatic attempt — what `AutoBackupScheduler` acts on. */
export type AutomaticBackupResult =
  | { status: 'busy' }
  | { status: 'unchanged' }
  | { status: 'success'; entry: BackupLogEntry }
  | { status: 'failure'; error: unknown; entry: BackupLogEntry | null };

type DriveTrigger = Extract<BackupTrigger, 'manual' | 'automatic'>;

/**
 * The Google Drive half of backup: "Back up now", the automatic backup (both
 * go through the same `upload()`), listing, downloading and deleting Drive
 * backups.
 *
 * Guarantees:
 *  - Runs under the shared `BackupOperationLock`, so it never overlaps a
 *    restore, an export or another Drive backup.
 *  - Reads one consistent snapshot; on success marks only *that snapshot's*
 *    revision as backed up, so a change made during the upload stays pending.
 *  - An upload counts only after Drive's reported size (and MD5, when both
 *    sides have one) matches what was sent; a mismatching file is deleted.
 *  - Old Drive backups are pruned only after that, and only this install's
 *    (`domain/backup/retention.ts`).
 *  - Only ever *reads* the local database.
 *
 * Restoring is not done here — see `BackupRestoreService`.
 */
export class BackupService {
  constructor(
    private readonly payloads: BackupPayloadService,
    private readonly logRepository: BackupLogRepository,
    private readonly settingsRepository: BackupSettingsRepository,
    private readonly driveService: GoogleDriveBackupService,
    private readonly stateRepository: BackupStateRepository,
    private readonly lock: BackupOperationLock,
    private readonly now: () => number = Date.now,
  ) {}

  async listRemoteBackups(): Promise<DriveBackupFile[]> {
    return this.driveService.listBackups();
  }

  /**
   * "Back up now": always uploads (even if nothing changed), waiting for any
   * running backup/restore to finish first. Always ends by recording a
   * `BackupLogEntry` and updating `BackupSettings`; never throws.
   */
  async backupNow(trigger: DriveTrigger = 'manual'): Promise<BackupLogEntry> {
    return this.lock.run('drive_backup', async () => {
      const startedAt = this.now();
      try {
        const created = await this.prepare(startedAt);
        return await this.upload(trigger, startedAt, created);
      } catch (err) {
        return (await this.recordFailure(trigger, startedAt, err, { log: true })) as BackupLogEntry;
      }
    });
  }

  /**
   * One automatic attempt. Skips (without waiting) if another backup or
   * restore is running; skips the upload when the content is identical to
   * what this Google account already has. Offline attempts leave no trace
   * in the history; repeated failures are logged once (`logFailure`), with
   * the latest error still shown on the Backup screen.
   */
  async runAutomatic(options: { logFailure: boolean } = { logFailure: true }): Promise<AutomaticBackupResult> {
    const outcome = await this.lock.tryRun('auto_backup', async (): Promise<AutomaticBackupResult> => {
      const startedAt = this.now();
      try {
        const created = await this.prepare(startedAt);
        const [state, accountId] = await Promise.all([this.stateRepository.get(), this.driveService.getAccountId()]);
        if (state.lastUploadedHash === created.contentHash && state.lastUploadedAccount === accountId) {
          await this.stateRepository.markBackedUp({ revision: created.revision, contentHash: created.contentHash, accountId });
          return { status: 'unchanged' };
        }
        return { status: 'success', entry: await this.upload('automatic', startedAt, created) };
      } catch (err) {
        const kind = classifyBackupFailure(err);
        const entry = await this.recordFailure('automatic', startedAt, err, {
          log: kind !== 'offline' && (options.logFailure || kind !== 'retryable'),
          updateSettings: kind !== 'offline',
        });
        return { status: 'failure', error: err, entry };
      }
    });
    return outcome.ran ? outcome.value : { status: 'busy' };
  }

  private async prepare(startedAt: number): Promise<CreatedBackup> {
    if (!(await this.driveService.isSignedIn())) {
      throw new NotSignedInError('Sign in with Google Drive before backing up.');
    }
    return this.payloads.create(startedAt);
  }

  private async upload(trigger: DriveTrigger, startedAt: number, created: CreatedBackup): Promise<BackupLogEntry> {
    const [installId, accountId] = await Promise.all([this.stateRepository.getInstallId(), this.driveService.getAccountId()]);
    const fileName = backupFileName(startedAt);
    const uploaded = await this.driveService.uploadBackup(fileName, created.content, {
      appProperties: {
        app: DRIVE_APP_PROPERTY_APP,
        kind: trigger,
        formatVersion: String(created.payload.formatVersion),
        installId,
        contentHash: created.contentHash.slice(0, 64),
      },
    });
    await this.verifyUpload(uploaded, created);

    await this.stateRepository.markBackedUp({ revision: created.revision, contentHash: created.contentHash, accountId });
    await this.pruneOldBackups(installId, uploaded.id);

    const finishedAt = this.now();
    await this.settingsRepository.recordAttempt({
      status: 'success',
      finishedAt: new Date(finishedAt).toISOString(),
      errorMessage: null,
    });
    const entry = await this.logRepository.add({
      direction: 'backup',
      trigger,
      status: 'success',
      destination: 'google_drive',
      startedAt: new Date(startedAt).toISOString(),
      finishedAt: new Date(finishedAt).toISOString(),
      formatVersion: created.payload.formatVersion,
      sizeBytes: created.sizeBytes,
      counts: created.counts,
      errorMessage: null,
      fileName: uploaded.name || fileName,
      remoteFileId: uploaded.id,
      accountId,
    });
    await this.logRepository.prune(BACKUP_LOG_MAX_ROWS).catch(() => 0);
    return entry;
  }

  /** Throws (after deleting the bad file) unless Drive stored exactly what was sent. */
  private async verifyUpload(uploaded: DriveBackupFile, created: CreatedBackup): Promise<void> {
    let mismatch = uploaded.sizeBytes !== null && uploaded.sizeBytes !== created.sizeBytes;
    if (!mismatch && uploaded.md5Checksum) {
      const localMd5 = await this.payloads.md5Of(created.content);
      mismatch = localMd5 !== null && localMd5.toLowerCase() !== uploaded.md5Checksum.toLowerCase();
    }
    if (!mismatch) return;
    await this.driveService.deleteBackup(uploaded.id).catch(() => undefined);
    throw new DriveUnavailableError("Google Drive didn't store the backup correctly, so it was discarded. Metriqo will try again.", {
      reason: 'verification_failed',
    });
  }

  private async recordFailure(
    trigger: DriveTrigger,
    startedAt: number,
    err: unknown,
    options: { log: boolean; updateSettings?: boolean },
  ): Promise<BackupLogEntry | null> {
    const message = errorMessageOf(err);
    const finishedAt = this.now();
    if (options.updateSettings ?? true) {
      await this.settingsRepository.recordAttempt({
        status: 'failure',
        finishedAt: new Date(finishedAt).toISOString(),
        errorMessage: message,
      });
    }
    if (!options.log) return null;
    return this.logRepository.add({
      direction: 'backup',
      trigger,
      status: 'failure',
      destination: 'google_drive',
      startedAt: new Date(startedAt).toISOString(),
      finishedAt: new Date(finishedAt).toISOString(),
      formatVersion: null,
      sizeBytes: null,
      counts: null,
      errorMessage: message,
    });
  }

  /** The raw content of one Drive backup. Throws the Drive service's typed errors (offline, not signed in, unavailable). */
  async downloadBackup(fileId: string): Promise<string> {
    if (!(await this.driveService.isSignedIn())) {
      throw new Error('Sign in with Google Drive to use this backup.');
    }
    return this.driveService.downloadBackup(fileId);
  }

  /** Deletes a backup file from Google Drive, and its history row if there is one. */
  async deleteRemoteBackup(fileId: string, logEntryId: string | null): Promise<void> {
    await this.driveService.deleteBackup(fileId);
    if (logEntryId) {
      await this.logRepository.remove(logEntryId);
    }
  }

  /** Applies the retention policy to this install's Drive backups. Best-effort: a pruning failure never fails the backup that triggered it. */
  private async pruneOldBackups(installId: string, keepId: string): Promise<void> {
    try {
      const files = await this.driveService.listBackups();
      const stale = selectBackupsToDelete(files, { installId, now: this.now(), keepIds: [keepId] });
      for (const file of stale) {
        await this.driveService.deleteBackup(file.id);
      }
    } catch {
      // Retention is housekeeping, not part of the safety contract — ignored.
    }
  }
}

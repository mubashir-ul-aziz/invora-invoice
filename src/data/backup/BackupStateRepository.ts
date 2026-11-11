import type { AutoBackupBlockedReason, BackupState } from '@/domain/backup/types';

/**
 * The `backup_state` row: what has changed since the last good Drive backup,
 * and the automatic-backup retry state. See the doc comment on
 * `backupState` in `data/db/schema.ts`.
 *
 * `dataRevision`/`lastChangedAt` are never written here — SQLite triggers
 * own them. Every write below only ever moves `backedUpRevision` forward
 * (`MAX(old, new)`), so a change committed while an upload was in flight is
 * never marked as backed up.
 */
export interface BackupStateRepository {
  get(): Promise<BackupState>;
  /** A verified upload (or an "unchanged" check) covered everything up to `revision`. Clears failures and blocks. */
  markBackedUp(input: { revision: number; contentHash: string; accountId: string | null }): Promise<void>;
  /** One failed automatic attempt: bumps the failure count and sets the backoff gate / block. */
  recordFailure(input: { nextAttemptAt: number | null; blockedReason: AutoBackupBlockedReason | null }): Promise<BackupState>;
  /** Forget what was uploaded (sign-in, sign-out, account switch) so the next check uploads, and clear any retry gate or block. */
  resetUploadState(): Promise<void>;
  /** This install's random id, created on first use. Never the RevenueCat identity. */
  getInstallId(): Promise<string>;
}

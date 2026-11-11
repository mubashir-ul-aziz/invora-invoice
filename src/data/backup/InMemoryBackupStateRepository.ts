import { EMPTY_BACKUP_STATE, type AutoBackupBlockedReason, type BackupState } from '@/domain/backup/types';

import type { BackupStateRepository } from './BackupStateRepository';

/**
 * Mock/testing implementation. `recordChange()` plays the role the SQLite
 * triggers play for `SqliteBackupStateRepository`: every committed change
 * bumps the revision and moves the debounce anchor.
 */
export class InMemoryBackupStateRepository implements BackupStateRepository {
  private state: BackupState = { ...EMPTY_BACKUP_STATE };

  constructor(private readonly now: () => number = Date.now) {}

  /** Test hook standing in for the `backup_dirty_*` triggers. */
  recordChange(at: number = this.now()): void {
    this.state = { ...this.state, dataRevision: this.state.dataRevision + 1, lastChangedAt: at };
  }

  /** Synchronous revision read, for `InMemoryBackupRepository`'s snapshot hook. */
  currentRevision(): number {
    return this.state.dataRevision;
  }

  async get(): Promise<BackupState> {
    return { ...this.state };
  }

  async markBackedUp(input: { revision: number; contentHash: string; accountId: string | null }): Promise<void> {
    this.state = {
      ...this.state,
      backedUpRevision: Math.max(this.state.backedUpRevision, input.revision),
      lastUploadedHash: input.contentHash,
      lastUploadedAccount: input.accountId,
      consecutiveFailures: 0,
      nextAttemptAt: null,
      blockedReason: null,
    };
  }

  async recordFailure(input: { nextAttemptAt: number | null; blockedReason: AutoBackupBlockedReason | null }): Promise<BackupState> {
    this.state = {
      ...this.state,
      consecutiveFailures: this.state.consecutiveFailures + 1,
      nextAttemptAt: input.nextAttemptAt,
      blockedReason: input.blockedReason,
    };
    return { ...this.state };
  }

  async resetUploadState(): Promise<void> {
    this.state = {
      ...this.state,
      lastUploadedHash: null,
      lastUploadedAccount: null,
      consecutiveFailures: 0,
      nextAttemptAt: null,
      blockedReason: null,
    };
  }

  async getInstallId(): Promise<string> {
    if (!this.state.installId) {
      this.state = { ...this.state, installId: 'install_test' };
    }
    return this.state.installId as string;
  }
}

import { eq, sql } from 'drizzle-orm';

import { generateLocalId } from '@/lib/id';
import { EMPTY_BACKUP_STATE, type AutoBackupBlockedReason, type BackupState } from '@/domain/backup/types';

import { getDatabase, getDrizzle } from '../db/client';
import { backupState } from '../db/schema';
import type { BackupStateRepository } from './BackupStateRepository';

const STATE_ID = 'default';

function toState(row: typeof backupState.$inferSelect | undefined): BackupState {
  if (!row) return { ...EMPTY_BACKUP_STATE };
  return {
    dataRevision: row.dataRevision,
    lastChangedAt: row.lastChangedAt ?? null,
    backedUpRevision: row.backedUpRevision,
    lastUploadedHash: row.lastUploadedHash ?? null,
    lastUploadedAccount: row.lastUploadedAccount ?? null,
    consecutiveFailures: row.consecutiveFailures,
    nextAttemptAt: row.nextAttemptAt ?? null,
    blockedReason: (row.blockedReason as AutoBackupBlockedReason | null) ?? null,
    installId: row.installId ?? null,
  };
}

/** Real implementation over the `backup_state` row created by `CREATE_TABLES_SQL`. Tested against real SQLite (`node:sqlite`) in `__tests__/SqliteBackupStateRepository.test.ts`. */
export class SqliteBackupStateRepository implements BackupStateRepository {
  private async ensureRow(): Promise<void> {
    await getDatabase();
    await getDrizzle().insert(backupState).values({ id: STATE_ID }).onConflictDoNothing();
  }

  async get(): Promise<BackupState> {
    await this.ensureRow();
    const rows = await getDrizzle().select().from(backupState).where(eq(backupState.id, STATE_ID));
    return toState(rows[0]);
  }

  async markBackedUp(input: { revision: number; contentHash: string; accountId: string | null }): Promise<void> {
    await this.ensureRow();
    await getDrizzle()
      .update(backupState)
      .set({
        backedUpRevision: sql`MAX(${backupState.backedUpRevision}, ${input.revision})`,
        lastUploadedHash: input.contentHash,
        lastUploadedAccount: input.accountId,
        consecutiveFailures: 0,
        nextAttemptAt: null,
        blockedReason: null,
      })
      .where(eq(backupState.id, STATE_ID));
  }

  async recordFailure(input: { nextAttemptAt: number | null; blockedReason: AutoBackupBlockedReason | null }): Promise<BackupState> {
    await this.ensureRow();
    await getDrizzle()
      .update(backupState)
      .set({
        consecutiveFailures: sql`${backupState.consecutiveFailures} + 1`,
        nextAttemptAt: input.nextAttemptAt,
        blockedReason: input.blockedReason,
      })
      .where(eq(backupState.id, STATE_ID));
    return this.get();
  }

  async resetUploadState(): Promise<void> {
    await this.ensureRow();
    await getDrizzle()
      .update(backupState)
      .set({ lastUploadedHash: null, lastUploadedAccount: null, consecutiveFailures: 0, nextAttemptAt: null, blockedReason: null })
      .where(eq(backupState.id, STATE_ID));
  }

  async getInstallId(): Promise<string> {
    const state = await this.get();
    if (state.installId) return state.installId;
    const installId = generateLocalId('install_');
    // Only fills an empty id, so two racing callers can't end up with different ids.
    await getDrizzle()
      .update(backupState)
      .set({ installId: sql`COALESCE(${backupState.installId}, ${installId})` })
      .where(eq(backupState.id, STATE_ID));
    return (await this.get()).installId ?? installId;
  }
}

import { generateLocalId } from '@/lib/id';
import type { BackupLogEntry } from '@/domain/backup/types';

import type { BackupLogEntryInput, BackupLogRepository } from './BackupLogRepository';

/** Mock/testing implementation — see `SqliteBackupLogRepository` for the real one. */
export class InMemoryBackupLogRepository implements BackupLogRepository {
  private entries: BackupLogEntry[] = [];

  async list(): Promise<BackupLogEntry[]> {
    return [...this.entries].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
  }

  async get(id: string): Promise<BackupLogEntry | null> {
    return this.entries.find((entry) => entry.id === id) ?? null;
  }

  async add(entry: BackupLogEntryInput): Promise<BackupLogEntry> {
    const saved: BackupLogEntry = {
      id: generateLocalId('backuplog_'),
      ...entry,
      fileName: entry.fileName ?? null,
      fileUri: entry.fileUri ?? null,
      remoteFileId: entry.remoteFileId ?? null,
      accountId: entry.accountId ?? null,
    };
    this.entries.push(saved);
    return saved;
  }

  async remove(id: string): Promise<void> {
    this.entries = this.entries.filter((entry) => entry.id !== id);
  }

  async prune(maxRows: number): Promise<number> {
    const sorted = await this.list();
    const stale = new Set(sorted.slice(maxRows).filter((entry) => !entry.fileUri).map((entry) => entry.id));
    this.entries = this.entries.filter((entry) => !stale.has(entry.id));
    return stale.size;
  }
}

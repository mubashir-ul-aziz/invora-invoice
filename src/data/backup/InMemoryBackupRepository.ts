import type { BackupTables } from '@/domain/backup/types';

import type { BackupRepository, BackupSnapshot } from './BackupRepository';

function emptyTables(): BackupTables {
  return {
    business: [],
    socialLinks: [],
    paymentMethods: [],
    items: [],
    customers: [],
    invoices: [],
    invoiceItems: [],
    payments: [],
  };
}

function cloneTables(tables: BackupTables): BackupTables {
  return JSON.parse(JSON.stringify(tables)) as BackupTables;
}

/**
 * Mock/testing implementation, following the frontend-first pattern every
 * prior phase used — lets `BackupService`'s orchestration (backup, restore,
 * retention pruning, error handling) be unit-tested without a device. Its
 * `restoreAll()` deliberately mirrors the *safety guarantee*
 * `SqliteBackupRepository` gets for free from a real SQL transaction: it
 * snapshots the current tables first, and rolls back to that exact snapshot
 * if anything fails partway — see `simulateFailureOnRestore` and the
 * "Failed restore leaves existing data intact" test.
 */
export class InMemoryBackupRepository implements BackupRepository {
  private tables: BackupTables;
  /** When set, `restoreAll()` throws this error after (simulated) partial application, then rolls back — see the doc comment above. */
  simulateFailureOnRestore: Error | null = null;

  /**
   * `revision` reports the current change revision (the role the
   * `backup_state` triggers play in SQLite); `onChange` is called after a
   * successful `restoreAll()`, like the triggers firing for restored rows.
   */
  constructor(
    seed: BackupTables = emptyTables(),
    private readonly hooks: { revision?: () => number; onChange?: () => void } = {},
  ) {
    this.tables = cloneTables(seed);
  }

  async exportAll(): Promise<BackupTables> {
    return cloneTables(this.tables);
  }

  async exportSnapshot(): Promise<BackupSnapshot> {
    return { revision: this.hooks.revision?.() ?? 0, tables: cloneTables(this.tables) };
  }

  /** Test helper: replace the data directly (an app write), notifying `onChange` like the triggers would. */
  replaceForTest(tables: BackupTables): void {
    this.tables = cloneTables(tables);
    this.hooks.onChange?.();
  }

  /** How many times `restoreAll()` was called — lets tests prove a rejected file never reached the database. */
  restoreCalls = 0;

  async restoreAll(tables: BackupTables): Promise<void> {
    this.restoreCalls += 1;
    const previous = cloneTables(this.tables);
    // Apply first (like a transaction's writes before COMMIT)...
    this.tables = cloneTables(tables);
    if (this.simulateFailureOnRestore) {
      // ...then, if the simulated failure fires, roll back to the
      // pre-restore snapshot before propagating the error — exactly what a
      // real SQLite `ROLLBACK` gives `SqliteBackupRepository` for free.
      this.tables = previous;
      const error = this.simulateFailureOnRestore;
      throw error;
    }
    this.hooks.onChange?.();
  }
}

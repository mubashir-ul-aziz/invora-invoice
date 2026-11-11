export type BackupOperationKind = 'drive_backup' | 'auto_backup' | 'export' | 'restore';

/**
 * One backup or restore at a time, across Google Drive backups (manual and
 * automatic), exports and restores — so a restore can never replace the data
 * while an upload is reading it, and two automatic runs never overlap.
 *
 * `run()` queues behind whatever is running (a manual action simply waits);
 * `tryRun()` skips when anything is running or queued (the automatic
 * scheduler re-checks later). Not re-entrant: code already holding the lock
 * must call the unlocked variants (e.g. `LocalBackupService.createSafetyBackup()`
 * inside a restore) instead of acquiring it again.
 *
 * In-process only. A separate OS background task would need a cross-process
 * lease as well — see `METRIQO_AUTO_BACKUP_IMPLEMENTATION.md`.
 */
export class BackupOperationLock {
  private tail: Promise<void> = Promise.resolve();
  private pending = 0;
  private holder: BackupOperationKind | null = null;
  private readonly idleListeners = new Set<() => void>();

  isBusy(): boolean {
    return this.pending > 0;
  }

  current(): BackupOperationKind | null {
    return this.holder;
  }

  async run<T>(kind: BackupOperationKind, task: () => Promise<T>): Promise<T> {
    this.pending += 1;
    const previous = this.tail;
    let release: () => void = () => undefined;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    this.holder = kind;
    try {
      return await task();
    } finally {
      this.holder = null;
      this.pending -= 1;
      release();
      if (this.pending === 0) {
        this.idleListeners.forEach((listener) => listener());
      }
    }
  }

  /** Runs `task` only if nothing else is running or queued. */
  async tryRun<T>(kind: BackupOperationKind, task: () => Promise<T>): Promise<{ ran: true; value: T } | { ran: false }> {
    if (this.isBusy()) {
      return { ran: false };
    }
    return { ran: true, value: await this.run(kind, task) };
  }

  /** Called every time the lock becomes free. Returns an unsubscribe function. */
  onIdle(listener: () => void): () => void {
    this.idleListeners.add(listener);
    return () => {
      this.idleListeners.delete(listener);
    };
  }
}

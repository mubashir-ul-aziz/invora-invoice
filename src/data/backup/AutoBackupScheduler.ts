import { classifyBackupFailure, retryDelayMs } from '@/domain/backup/retryPolicy';
import { AUTO_BACKUP_DEBOUNCE_MS, type AutoBackupBlockedReason, type BackupState } from '@/domain/backup/types';

import type { ConnectivityService } from '../subscription/ConnectivityService';
import type { BackupOperationLock } from './BackupOperationLock';
import type { BackupService } from './BackupService';
import type { BackupSettingsRepository } from './BackupSettingsRepository';
import type { BackupStateRepository } from './BackupStateRepository';
import type { GoogleDriveBackupService } from './googleDrive/GoogleDriveBackupService';

/** What the Backup screen shows about automatic backup right now. */
export type AutoBackupStatus =
  | { kind: 'off' }
  | { kind: 'up_to_date' }
  /** Changes are waiting for the 2-minute quiet period. */
  | { kind: 'pending'; dueAt: number }
  | { kind: 'waiting_for_network' }
  | { kind: 'backing_up' }
  | { kind: 'retry_scheduled'; retryAt: number }
  | { kind: 'blocked'; reason: AutoBackupBlockedReason };

export type AutoBackupCheckReason = 'startup' | 'foreground' | 'change' | 'online' | 'timer' | 'idle' | 'settings' | 'manual';

interface Timers {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface AutoBackupSchedulerDeps {
  backupService: Pick<BackupService, 'runAutomatic'>;
  stateRepository: BackupStateRepository;
  settingsRepository: Pick<BackupSettingsRepository, 'getSettings'>;
  driveService: Pick<GoogleDriveBackupService, 'isSignedIn' | 'getAccountId'>;
  connectivity: ConnectivityService;
  lock: BackupOperationLock;
  now?: () => number;
  timers?: Timers;
  random?: () => number;
  debounceMs?: number;
  /** How long a burst of change notifications is coalesced before one check runs. */
  changeCoalesceMs?: number;
}

/** How long to wait before retrying after an attempt failed as offline although the OS reported a connection. */
export const OFFLINE_RECHECK_MS = 60_000;

const DEFAULT_TIMERS: Timers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Decides *when* an automatic Google Drive backup runs; the backup itself is
 * always `BackupService.runAutomatic()`, so there is still only one upload
 * path.
 *
 * Rules:
 *  - Something needs uploading when the change revision is ahead of the
 *    backed-up revision, nothing was ever uploaded, or a different Google
 *    account is connected.
 *  - It runs `debounceMs` (2 min) after the **last** change, so a burst of
 *    edits becomes one upload; `BackupService` skips the upload entirely if
 *    the content turns out identical.
 *  - Offline: wait for the connectivity listener (no failure counted).
 *    Retryable failure: exponential backoff, persisted in `backup_state`.
 *    Signed out / Drive full: stop until the user acts.
 *  - Single-flight: overlapping checks collapse into one, and a running
 *    backup/restore makes it wait for the lock to go idle.
 *
 * Everything that matters is persisted (`backup_state`), so a killed app
 * resumes correctly on the next `check('startup')`. Timers are only an
 * in-process convenience while the JS runtime is alive — this is foreground
 * automatic backup, not an OS background job.
 */
export class AutoBackupScheduler {
  private readonly now: () => number;
  private readonly timers: Timers;
  private readonly random: () => number;
  private readonly debounceMs: number;
  private readonly changeCoalesceMs: number;

  private status: AutoBackupStatus = { kind: 'off' };
  private readonly listeners = new Set<(status: AutoBackupStatus) => void>();
  private running: Promise<AutoBackupStatus> | null = null;
  private rerun = false;
  private dueTimer: unknown = null;
  private changeTimer: unknown = null;
  private unsubscribers: (() => void)[] = [];
  private started = false;
  /** In-memory pause after an attempt failed as offline while the OS still claimed to be online (captive portal, flaky DNS). Not a counted failure. */
  private offlineUntil = 0;

  constructor(private readonly deps: AutoBackupSchedulerDeps) {
    this.now = deps.now ?? Date.now;
    this.timers = deps.timers ?? DEFAULT_TIMERS;
    this.random = deps.random ?? Math.random;
    this.debounceMs = deps.debounceMs ?? AUTO_BACKUP_DEBOUNCE_MS;
    this.changeCoalesceMs = deps.changeCoalesceMs ?? 500;
  }

  /** Subscribes to connectivity and the operation lock, then runs the startup check. Idempotent. */
  start(): Promise<AutoBackupStatus> {
    if (!this.started) {
      this.started = true;
      this.unsubscribers.push(
        this.deps.connectivity.subscribe((online) => {
          if (online) {
            this.offlineUntil = 0;
            void this.check('online');
          }
        }),
        this.deps.lock.onIdle(() => {
          // Our own automatic run also releases the lock; that case is handled inside evaluate().
          if (!this.running) void this.check('idle');
        }),
      );
    }
    return this.check('startup');
  }

  stop(): void {
    this.started = false;
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
    this.clearDueTimer();
    if (this.changeTimer !== null) {
      this.timers.clearTimeout(this.changeTimer);
      this.changeTimer = null;
    }
  }

  getStatus(): AutoBackupStatus {
    return this.status;
  }

  /** Resolves once no check is running (including re-runs it queued). */
  async whenIdle(): Promise<void> {
    while (this.running) {
      await this.running;
    }
  }

  subscribe(listener: (status: AutoBackupStatus) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** A backed-up table changed (SQLite change listener). Bursts are coalesced into one check. */
  notifyChanged(): void {
    if (!this.started || this.changeTimer !== null) return;
    this.changeTimer = this.timers.setTimeout(() => {
      this.changeTimer = null;
      void this.check('change');
    }, this.changeCoalesceMs);
  }

  /**
   * Re-evaluates and, when due, runs one automatic backup. Never throws.
   * A check requested while one is running runs once more afterwards.
   */
  check(_reason: AutoBackupCheckReason): Promise<AutoBackupStatus> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    this.running = (async () => {
      let result: AutoBackupStatus;
      do {
        this.rerun = false;
        result = await this.evaluate().catch(() => this.status);
      } while (this.rerun);
      return result;
    })().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private setStatus(status: AutoBackupStatus): AutoBackupStatus {
    this.status = status;
    this.listeners.forEach((listener) => listener(status));
    return status;
  }

  private clearDueTimer(): void {
    if (this.dueTimer !== null) {
      this.timers.clearTimeout(this.dueTimer);
      this.dueTimer = null;
    }
  }

  private armDueTimer(dueAt: number): void {
    this.clearDueTimer();
    if (!this.started) return;
    this.dueTimer = this.timers.setTimeout(() => {
      this.dueTimer = null;
      void this.check('timer');
    }, Math.max(0, dueAt - this.now()));
  }

  private needsUpload(state: BackupState, accountId: string | null): boolean {
    return (
      state.dataRevision > state.backedUpRevision || state.lastUploadedHash === null || state.lastUploadedAccount !== accountId
    );
  }

  private async evaluate(): Promise<AutoBackupStatus> {
    this.clearDueTimer();
    const settings = await this.deps.settingsRepository.getSettings();
    if (!settings.autoBackupEnabled || !(await this.deps.driveService.isSignedIn())) {
      return this.setStatus({ kind: 'off' });
    }

    const state = await this.deps.stateRepository.get();
    if (state.blockedReason) {
      return this.setStatus({ kind: 'blocked', reason: state.blockedReason });
    }
    const accountId = await this.deps.driveService.getAccountId();
    if (!this.needsUpload(state, accountId)) {
      return this.setStatus({ kind: 'up_to_date' });
    }

    const debounceDue =
      state.dataRevision > state.backedUpRevision && state.lastChangedAt !== null ? state.lastChangedAt + this.debounceMs : 0;
    const retryDue = state.nextAttemptAt ?? 0;
    const dueAt = Math.max(debounceDue, retryDue);
    if (this.now() < dueAt) {
      this.armDueTimer(dueAt);
      return this.setStatus(retryDue >= debounceDue ? { kind: 'retry_scheduled', retryAt: retryDue } : { kind: 'pending', dueAt });
    }

    if (this.now() < this.offlineUntil) {
      this.armDueTimer(this.offlineUntil);
      return this.setStatus({ kind: 'waiting_for_network' });
    }
    if (!(await this.deps.connectivity.isOnline())) {
      return this.setStatus({ kind: 'waiting_for_network' });
    }
    if (this.deps.lock.isBusy()) {
      // The lock's idle listener re-checks as soon as the running operation ends.
      return this.setStatus({ kind: 'pending', dueAt: this.now() });
    }

    this.setStatus({ kind: 'backing_up' });
    const result = await this.deps.backupService.runAutomatic({ logFailure: state.consecutiveFailures === 0 });

    switch (result.status) {
      case 'busy':
        return this.setStatus({ kind: 'pending', dueAt: this.now() });
      case 'unchanged':
      case 'success':
        // Changes made during the upload are still ahead of the backed-up
        // revision — evaluate again to schedule them.
        this.rerun = true;
        return this.setStatus({ kind: 'up_to_date' });
      case 'failure':
        return this.handleFailure(result.error, state);
    }
  }

  private async handleFailure(error: unknown, before: BackupState): Promise<AutoBackupStatus> {
    switch (classifyBackupFailure(error)) {
      case 'offline':
        // The connectivity listener retries when the network returns; this
        // timer covers "online" networks that can't actually reach Google.
        this.offlineUntil = this.now() + OFFLINE_RECHECK_MS;
        this.armDueTimer(this.offlineUntil);
        return this.setStatus({ kind: 'waiting_for_network' });
      case 'signed_out':
        await this.deps.stateRepository.recordFailure({ nextAttemptAt: null, blockedReason: 'signed_out' });
        return this.setStatus({ kind: 'blocked', reason: 'signed_out' });
      case 'quota':
        await this.deps.stateRepository.recordFailure({ nextAttemptAt: null, blockedReason: 'quota' });
        return this.setStatus({ kind: 'blocked', reason: 'quota' });
      default: {
        const retryAt = this.now() + retryDelayMs(before.consecutiveFailures + 1, this.random);
        await this.deps.stateRepository.recordFailure({ nextAttemptAt: retryAt, blockedReason: null });
        this.armDueTimer(retryAt);
        return this.setStatus({ kind: 'retry_scheduled', retryAt });
      }
    }
  }
}

import { realisticBackupTables } from '@/domain/backup/testFixtures';
import { AUTO_BACKUP_DEBOUNCE_MS } from '@/domain/backup/types';

import { FakeConnectivityService } from '../../subscription/ConnectivityService';
import { AutoBackupScheduler, OFFLINE_RECHECK_MS } from '../AutoBackupScheduler';
import { DriveUnavailableError, NotSignedInError } from '../googleDrive/GoogleDriveBackupService';
import { createBackupHarness } from '../testHarness';

const MINUTE = 60_000;

/** Deterministic timers driven by the same fake clock the services use. */
function fakeTimers(clock: { now: number }) {
  let seq = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  return {
    timers: {
      setTimeout: (fn: () => void, ms: number) => {
        seq += 1;
        pending.set(seq, { at: clock.now + ms, fn });
        return seq;
      },
      clearTimeout: (handle: unknown) => {
        pending.delete(handle as number);
      },
    },
    /** Advances the clock, firing due timers in order. */
    advance(ms: number) {
      const target = clock.now + ms;
      for (;;) {
        const next = [...pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        pending.delete(next[0]);
        clock.now = Math.max(clock.now, next[1].at);
        next[1].fn();
      }
      clock.now = target;
    },
    count: () => pending.size,
  };
}

async function setup(opts: { online?: boolean; signedIn?: boolean; enabled?: boolean } = {}) {
  const clock = { now: Date.parse('2026-11-11T09:00:00.000Z') };
  const harness = createBackupHarness({ seed: realisticBackupTables(), clock: () => clock.now });
  const connectivity = new FakeConnectivityService(opts.online ?? true);
  const timerControl = fakeTimers(clock);
  if (opts.signedIn ?? true) await harness.driveService.signIn();
  if (opts.enabled ?? true) await harness.settingsRepository.saveSettings({ autoBackupEnabled: true });

  const makeScheduler = () =>
    new AutoBackupScheduler({
      backupService: harness.backupService,
      stateRepository: harness.stateRepository,
      settingsRepository: harness.settingsRepository,
      driveService: harness.driveService,
      connectivity,
      lock: harness.lock,
      now: () => clock.now,
      timers: timerControl.timers,
      random: () => 0.5,
      changeCoalesceMs: 0,
    });
  const scheduler = makeScheduler();

  /** An app write: change the data (the repository bumps the revision like the SQLite triggers) and notify the scheduler like the SQLite change listener does. */
  const edit = (name = `Edited ${clock.now}`) => {
    const tables = realisticBackupTables();
    tables.customers[0] = { ...tables.customers[0], name };
    harness.backupRepository.replaceForTest(tables);
    scheduler.notifyChanged();
  };

  const advance = async (ms: number) => {
    timerControl.advance(ms);
    await scheduler.whenIdle();
  };

  return { ...harness, clock, connectivity, scheduler, makeScheduler, edit, advance, timerControl };
}

describe('AutoBackupScheduler — when it runs', () => {
  it('is off when automatic backup is disabled or Drive is not connected', async () => {
    const disabled = await setup({ enabled: false });
    await expect(disabled.scheduler.start()).resolves.toEqual({ kind: 'off' });

    const signedOut = await setup({ signedIn: false });
    await expect(signedOut.scheduler.start()).resolves.toEqual({ kind: 'off' });
    expect(signedOut.driveService.uploadCount).toBe(0);
  });

  it('uploads right away when this account has never been backed up', async () => {
    const t = await setup();
    await expect(t.scheduler.start()).resolves.toEqual({ kind: 'up_to_date' });

    expect(t.driveService.uploadCount).toBe(1);
    const [entry] = await t.logRepository.list();
    expect(entry).toMatchObject({ trigger: 'automatic', status: 'success', accountId: 'google-sub-owner' });
  });

  it('does nothing on startup/foreground when nothing changed', async () => {
    const t = await setup();
    await t.scheduler.start();
    await t.scheduler.check('foreground');
    await t.scheduler.check('startup');

    expect(t.driveService.uploadCount).toBe(1);
  });

  it('waits two minutes after a change, then uploads once', async () => {
    const t = await setup();
    await t.scheduler.start();

    t.edit();
    await t.scheduler.check('change');
    expect(t.scheduler.getStatus()).toEqual({ kind: 'pending', dueAt: t.clock.now + AUTO_BACKUP_DEBOUNCE_MS });

    await t.advance(AUTO_BACKUP_DEBOUNCE_MS - 1000);
    expect(t.driveService.uploadCount).toBe(1);

    await t.advance(1000);
    expect(t.driveService.uploadCount).toBe(2);
    expect(t.scheduler.getStatus()).toEqual({ kind: 'up_to_date' });
  });

  it('coalesces a burst of changes into one upload, two minutes after the last', async () => {
    const t = await setup();
    await t.scheduler.start();

    for (let i = 0; i < 5; i += 1) {
      t.edit(`Burst ${i}`);
      await t.advance(30_000);
    }
    expect(t.driveService.uploadCount).toBe(1);

    await t.advance(AUTO_BACKUP_DEBOUNCE_MS - 30_000);
    expect(t.driveService.uploadCount).toBe(2);
    await t.advance(10 * MINUTE);
    expect(t.driveService.uploadCount).toBe(2);
  });

  it('after an app restart, a change older than two minutes uploads immediately', async () => {
    const t = await setup();
    await t.scheduler.start();
    t.edit();
    await t.scheduler.check('change');
    t.scheduler.stop(); // the app was killed before the timer fired

    t.clock.now += 10 * MINUTE;
    const restarted = t.makeScheduler();
    await restarted.start();

    expect(t.driveService.uploadCount).toBe(2);
    restarted.stop();
  });

  it('after a restart within the quiet period, waits only for the remainder', async () => {
    const t = await setup();
    await t.scheduler.start();
    t.edit();
    t.scheduler.stop();

    t.clock.now += 30_000;
    const restarted = t.makeScheduler();
    await expect(restarted.start()).resolves.toMatchObject({ kind: 'pending', dueAt: t.clock.now + 90_000 });
    restarted.stop();
  });
});

describe('AutoBackupScheduler — never loses a change', () => {
  it('a change made during an upload stays pending and is uploaded next', async () => {
    const t = await setup();
    await t.scheduler.start();
    t.edit('Before upload');
    await t.advance(AUTO_BACKUP_DEBOUNCE_MS);
    expect(t.driveService.uploadCount).toBe(2);

    let revisionAtSnapshot = 0;
    t.edit('Second edit');
    t.driveService.onUpload = async () => {
      revisionAtSnapshot = t.stateRepository.currentRevision();
      t.edit('Edited while uploading');
      t.driveService.onUpload = null;
    };
    await t.advance(AUTO_BACKUP_DEBOUNCE_MS);

    const state = await t.stateRepository.get();
    expect(state.backedUpRevision).toBe(revisionAtSnapshot);
    expect(state.dataRevision).toBeGreaterThan(state.backedUpRevision);
    expect(t.scheduler.getStatus()).toMatchObject({ kind: 'pending' });

    await t.advance(AUTO_BACKUP_DEBOUNCE_MS);
    expect(t.driveService.uploadCount).toBe(4);
    const after = await t.stateRepository.get();
    expect(after.backedUpRevision).toBe(after.dataRevision);
  });

  it('skips the upload when the content is unchanged (edit then undo)', async () => {
    const t = await setup();
    await t.scheduler.start();

    t.backupRepository.replaceForTest(realisticBackupTables()); // same content, new revision
    t.scheduler.notifyChanged();
    await t.advance(AUTO_BACKUP_DEBOUNCE_MS);

    expect(t.driveService.uploadCount).toBe(1);
    const state = await t.stateRepository.get();
    expect(state.backedUpRevision).toBe(state.dataRevision);
  });

  it('uploads unchanged content again for a different Google account', async () => {
    const t = await setup();
    await t.scheduler.start();

    t.driveService.accountId = 'google-sub-other';
    await t.scheduler.check('settings');

    expect(t.driveService.uploadCount).toBe(2);
  });
});

describe('AutoBackupScheduler — offline and retries', () => {
  it('waits for the network without counting a failure, then uploads when it returns', async () => {
    const t = await setup({ online: false });
    await expect(t.scheduler.start()).resolves.toEqual({ kind: 'waiting_for_network' });
    expect(t.driveService.uploadCount).toBe(0);
    await expect(t.logRepository.list()).resolves.toEqual([]);

    t.connectivity.setOnline(true);
    await t.scheduler.whenIdle();

    expect(t.driveService.uploadCount).toBe(1);
  });

  it('an offline failure while the OS claims online is not counted and retries later', async () => {
    const t = await setup();
    t.driveService.simulateOffline = true;
    await expect(t.scheduler.start()).resolves.toEqual({ kind: 'waiting_for_network' });
    await expect(t.stateRepository.get()).resolves.toMatchObject({ consecutiveFailures: 0 });
    await expect(t.logRepository.list()).resolves.toEqual([]);

    t.driveService.simulateOffline = false;
    await t.advance(OFFLINE_RECHECK_MS);

    expect(t.driveService.uploadCount).toBe(1);
  });

  it('retries a Drive outage with exponential backoff and logs the streak once', async () => {
    const t = await setup();
    t.driveService.simulateUnavailable = true;

    await expect(t.scheduler.start()).resolves.toEqual({ kind: 'retry_scheduled', retryAt: t.clock.now + MINUTE });
    await t.advance(MINUTE);
    expect(t.scheduler.getStatus()).toEqual({ kind: 'retry_scheduled', retryAt: t.clock.now + 2 * MINUTE });
    await t.advance(2 * MINUTE);
    expect(t.scheduler.getStatus()).toEqual({ kind: 'retry_scheduled', retryAt: t.clock.now + 4 * MINUTE });

    const failures = (await t.logRepository.list()).filter((e) => e.status === 'failure');
    expect(failures).toHaveLength(1);
    await expect(t.settingsRepository.getSettings()).resolves.toMatchObject({ lastBackupStatus: 'failure' });

    t.driveService.simulateUnavailable = false;
    await t.advance(4 * MINUTE);
    expect(t.scheduler.getStatus()).toEqual({ kind: 'up_to_date' });
    await expect(t.stateRepository.get()).resolves.toMatchObject({ consecutiveFailures: 0, nextAttemptAt: null });
  });

  it('stops retrying when Google Drive is full, until a manual backup succeeds', async () => {
    const t = await setup();
    t.driveService.nextUploadError = new DriveUnavailableError('full', { status: 403, reason: 'storageQuotaExceeded' });

    await expect(t.scheduler.start()).resolves.toEqual({ kind: 'blocked', reason: 'quota' });
    t.edit();
    await t.advance(60 * MINUTE);
    expect(t.driveService.uploadCount).toBe(1);

    await expect(t.backupService.backupNow('manual')).resolves.toMatchObject({ status: 'success' });
    await t.scheduler.whenIdle();
    await expect(t.scheduler.check('manual')).resolves.toEqual({ kind: 'up_to_date' });
  });

  it('stops when the Google session is gone', async () => {
    const t = await setup();
    t.driveService.nextUploadError = new NotSignedInError();

    await expect(t.scheduler.start()).resolves.toEqual({ kind: 'blocked', reason: 'signed_out' });
    await t.stateRepository.resetUploadState(); // what signing in again does
    await expect(t.scheduler.check('settings')).resolves.toEqual({ kind: 'up_to_date' });
  });
});

describe('AutoBackupScheduler — concurrency', () => {
  it('overlapping checks run one upload', async () => {
    const t = await setup();
    await Promise.all([t.scheduler.start(), t.scheduler.check('foreground'), t.scheduler.check('online')]);

    expect(t.driveService.uploadCount).toBe(1);
  });

  it('waits for a running restore, then backs up the restored data', async () => {
    const t = await setup();
    let release: () => void = () => undefined;
    const restoring = t.lock.run('restore', () => new Promise<void>((resolve) => (release = resolve)));

    await expect(t.scheduler.start()).resolves.toMatchObject({ kind: 'pending' });
    expect(t.driveService.uploadCount).toBe(0);

    release();
    await restoring;
    await t.scheduler.whenIdle();
    expect(t.driveService.uploadCount).toBe(1);
  });
});

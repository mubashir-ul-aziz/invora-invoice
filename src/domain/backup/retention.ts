import { BACKUP_RETENTION, DRIVE_APP_PROPERTY_APP, type DriveBackupFile } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** Whether `file` was made by this install. Files uploaded before installs were tagged count as this install's, so they still get cleaned up. */
export function isOwnedBy(file: DriveBackupFile, installId: string): boolean {
  const props = file.appProperties;
  if (!props || props.app !== DRIVE_APP_PROPERTY_APP || !props.installId) return true;
  return props.installId === installId;
}

export interface RetentionOptions {
  installId: string;
  now: number;
  /** Never deleted (the file that was just uploaded and verified). */
  keepIds?: string[];
  policy?: { recent: number; daily: number; weekly: number };
}

/**
 * Which Drive backups to delete after a new upload was verified. Only this
 * install's files are ever candidates — another phone on the same Google
 * account keeps its own backups. Kept from this install's files (newest
 * first): the newest `recent`, the newest of each of the last `daily` UTC
 * days, the newest of each of the last `weekly` weeks, and every `keepIds`
 * file. Everything else is returned for deletion. With at least one owned
 * file, at least one is always kept.
 */
export function selectBackupsToDelete(files: DriveBackupFile[], options: RetentionOptions): DriveBackupFile[] {
  const policy = options.policy ?? BACKUP_RETENTION;
  const owned = files
    .filter((file) => isOwnedBy(file, options.installId))
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

  const keep = new Set(options.keepIds ?? []);
  owned.slice(0, Math.max(1, policy.recent)).forEach((file) => keep.add(file.id));

  const seenDays = new Set<number>();
  const seenWeeks = new Set<number>();
  for (const file of owned) {
    const t = Date.parse(file.createdAt);
    if (Number.isNaN(t)) {
      keep.add(file.id); // Can't place it in time — never delete what we can't reason about.
      continue;
    }
    const age = options.now - t;
    const day = Math.floor(t / DAY_MS);
    const week = Math.floor(t / WEEK_MS);
    if (age < policy.daily * DAY_MS && !seenDays.has(day)) {
      seenDays.add(day);
      keep.add(file.id);
    }
    if (age < policy.weekly * WEEK_MS && !seenWeeks.has(week)) {
      seenWeeks.add(week);
      keep.add(file.id);
    }
  }

  return owned.filter((file) => !keep.has(file.id));
}

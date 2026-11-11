import { isOwnedBy, selectBackupsToDelete } from '../retention';
import type { DriveBackupFile } from '../types';

const NOW = Date.parse('2026-11-11T12:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function file(id: string, ageMs: number, installId: string | null = 'me'): DriveBackupFile {
  return {
    id,
    name: `metriqo-backup-${id}.json`,
    createdAt: new Date(NOW - ageMs).toISOString(),
    sizeBytes: 10,
    appProperties: installId ? { app: 'metriqo-invoice', installId } : null,
  };
}

const ids = (files: DriveBackupFile[]) => files.map((f) => f.id).sort();

describe('selectBackupsToDelete', () => {
  it('keeps everything while there are only a few backups', () => {
    const files = [file('a', 0), file('b', HOUR), file('c', 2 * HOUR)];
    expect(selectBackupsToDelete(files, { installId: 'me', now: NOW })).toEqual([]);
  });

  it('a burst of same-day backups keeps the newest 5 plus older daily/weekly representatives', () => {
    const burst = Array.from({ length: 30 }, (_, i) => file(`today${i}`, i * 2 * 60_000)); // every 2 min today
    const yesterday = [file('y1', DAY + HOUR), file('y2', DAY + 2 * HOUR)];
    const lastMonth = [file('m1', 20 * DAY), file('m2', 20 * DAY + HOUR)];
    const ancient = [file('old', 90 * DAY)];

    const toDelete = selectBackupsToDelete([...burst, ...yesterday, ...lastMonth, ...ancient], { installId: 'me', now: NOW });
    const deleted = new Set(toDelete.map((f) => f.id));

    ['today0', 'today1', 'today2', 'today3', 'today4'].forEach((id) => expect(deleted.has(id)).toBe(false));
    expect(deleted.has('today20')).toBe(true);
    expect(deleted.has('y1')).toBe(false); // newest of yesterday
    expect(deleted.has('y2')).toBe(true);
    expect(deleted.has('m1')).toBe(false); // newest of that week
    expect(deleted.has('m2')).toBe(true);
    expect(deleted.has('old')).toBe(true); // beyond 4 weeks
  });

  it("never deletes another install's backups", () => {
    const mine = Array.from({ length: 12 }, (_, i) => file(`me${i}`, i * 60_000));
    const theirs = Array.from({ length: 12 }, (_, i) => file(`other${i}`, 100 * DAY + i, 'other-phone'));

    const toDelete = selectBackupsToDelete([...mine, ...theirs], { installId: 'me', now: NOW });

    expect(toDelete.every((f) => f.id.startsWith('me'))).toBe(true);
  });

  it('never deletes the file just uploaded', () => {
    const files = Array.from({ length: 10 }, (_, i) => file(`f${i}`, i * 60_000));
    const toDelete = selectBackupsToDelete(files, { installId: 'me', now: NOW, keepIds: ['f9'], policy: { recent: 1, daily: 0, weekly: 0 } });

    expect(ids(toDelete)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8']);
  });

  it('always keeps at least one file, even with an empty policy', () => {
    const files = [file('only', 400 * DAY)];
    expect(selectBackupsToDelete(files, { installId: 'me', now: NOW, policy: { recent: 0, daily: 0, weekly: 0 } })).toEqual([]);
  });

  it('treats untagged legacy files as this install’s', () => {
    expect(isOwnedBy(file('legacy', 0, null), 'me')).toBe(true);
    expect(isOwnedBy(file('x', 0, 'other'), 'me')).toBe(false);
  });

  it('keeps files with an unreadable timestamp', () => {
    const broken = { ...file('broken', 0), createdAt: 'not-a-date' };
    const files = [...Array.from({ length: 8 }, (_, i) => file(`f${i}`, 100 * DAY + i)), broken];
    expect(selectBackupsToDelete(files, { installId: 'me', now: NOW }).some((f) => f.id === 'broken')).toBe(false);
  });
});

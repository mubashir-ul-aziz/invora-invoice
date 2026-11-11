/**
 * What an automatic backup should do after a failed attempt:
 *  - `offline`: not a failure — wait for connectivity, no backoff, no log row.
 *  - `signed_out`: stop until the user signs in again.
 *  - `quota`: Google Drive is full — stop until the user frees space (a
 *    manual backup or a new sign-in clears it).
 *  - `retryable`: outage, rate limit, timeout, local error — exponential backoff.
 *
 * Duck-typed on the error's `name`/`reason` so this pure module doesn't
 * depend on the data layer's error classes (`GoogleDriveBackupService.ts`).
 */
export type BackupFailureKind = 'offline' | 'signed_out' | 'quota' | 'retryable';

const SIGNED_OUT_REASONS = new Set(['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'invalid_grant']);

export function classifyBackupFailure(error: unknown): BackupFailureKind {
  if (!error || typeof error !== 'object') return 'retryable';
  const { name, reason } = error as { name?: unknown; reason?: unknown };
  if (name === 'OfflineError') return 'offline';
  if (name === 'NotSignedInError') return 'signed_out';
  if (reason === 'storageQuotaExceeded') return 'quota';
  if (typeof reason === 'string' && SIGNED_OUT_REASONS.has(reason)) return 'signed_out';
  return 'retryable';
}

const MINUTE = 60_000;
const BASE_DELAY_MS = MINUTE;
const NORMAL_CAP_MS = 60 * MINUTE;
const LONG_CAP_MS = 6 * 60 * MINUTE;
/** After this many consecutive failures the cap rises from 1 h to 6 h, so a persistent problem doesn't retry every hour forever. */
export const LONG_BACKOFF_AFTER_FAILURES = 6;
const JITTER = 0.2;

/**
 * Delay before the next automatic attempt, given how many attempts in a row
 * have now failed (1 = the first failure): 1, 2, 4, 8… minutes, capped at
 * 1 hour (6 hours after `LONG_BACKOFF_AFTER_FAILURES`), with ±20% jitter so
 * many devices don't retry in lockstep after a Google outage.
 */
export function retryDelayMs(consecutiveFailures: number, random: () => number = Math.random): number {
  const n = Math.max(1, Math.floor(consecutiveFailures));
  const cap = n > LONG_BACKOFF_AFTER_FAILURES ? LONG_CAP_MS : NORMAL_CAP_MS;
  const base = Math.min(cap, BASE_DELAY_MS * 2 ** Math.min(n - 1, 20));
  const jitter = 1 + (random() * 2 - 1) * JITTER;
  return Math.round(base * jitter);
}

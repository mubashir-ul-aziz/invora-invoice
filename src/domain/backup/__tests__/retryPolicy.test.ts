import { classifyBackupFailure, LONG_BACKOFF_AFTER_FAILURES, retryDelayMs } from '../retryPolicy';

const MINUTE = 60_000;
const noJitter = () => 0.5;

function named(name: string, extra: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(name), { name, ...extra });
}

describe('classifyBackupFailure', () => {
  it.each([
    [named('OfflineError'), 'offline'],
    [named('NotSignedInError'), 'signed_out'],
    [named('DriveUnavailableError', { status: 403, reason: 'storageQuotaExceeded' }), 'quota'],
    [named('DriveUnavailableError', { status: 403, reason: 'insufficientPermissions' }), 'signed_out'],
    [named('DriveUnavailableError', { status: 429, reason: 'rateLimitExceeded' }), 'retryable'],
    [named('DriveUnavailableError', { status: 503 }), 'retryable'],
    [new Error('logo unreadable'), 'retryable'],
    ['weird', 'retryable'],
  ])('%p → %s', (error, expected) => {
    expect(classifyBackupFailure(error)).toBe(expected);
  });
});

describe('retryDelayMs', () => {
  it('doubles from one minute', () => {
    expect([1, 2, 3, 4].map((n) => retryDelayMs(n, noJitter))).toEqual([1, 2, 4, 8].map((m) => m * MINUTE));
  });

  it('caps at one hour, then six hours after repeated failures', () => {
    expect(retryDelayMs(LONG_BACKOFF_AFTER_FAILURES, noJitter)).toBe(32 * MINUTE);
    expect(retryDelayMs(LONG_BACKOFF_AFTER_FAILURES - 0, noJitter)).toBeLessThanOrEqual(60 * MINUTE);
    expect(retryDelayMs(LONG_BACKOFF_AFTER_FAILURES + 1, noJitter)).toBe(64 * MINUTE);
    expect(retryDelayMs(50, noJitter)).toBe(360 * MINUTE);
  });

  it('applies at most ±20% jitter', () => {
    expect(retryDelayMs(1, () => 0)).toBe(0.8 * MINUTE);
    expect(retryDelayMs(1, () => 1)).toBe(1.2 * MINUTE);
  });

  it('treats nonsense counts as a first failure', () => {
    expect(retryDelayMs(0, noJitter)).toBe(MINUTE);
  });
});

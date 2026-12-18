/** The Metriqo PIN is always exactly this many digits. */
export const PIN_LENGTH = 4;

/** Wrong PINs allowed in a row before the app makes the user wait. */
export const PIN_FREE_ATTEMPTS = 5;

const FIRST_WAIT_MS = 30_000;
const MAX_WAIT_MS = 5 * 60_000;

/** What unlocks the app while App Lock is on. */
export type LockMethod = 'pin' | 'device';

export type PinCheckResult =
  | { status: 'ok' }
  /** Wrong PIN. `waitMs` > 0 means no new try is accepted for that long. */
  | { status: 'wrong'; waitMs: number }
  /** Not checked: still waiting after too many wrong PINs. */
  | { status: 'waiting'; waitMs: number };

export function isValidPin(pin: string): boolean {
  return new RegExp(`^[0-9]{${PIN_LENGTH}}$`).test(pin);
}

/** Wait after the `failedAttempts`-th wrong PIN in a row: none at first, then 30 s, 1 min, 2 min, 4 min, and 5 min from there on. */
export function pinWaitMs(failedAttempts: number): number {
  if (failedAttempts < PIN_FREE_ATTEMPTS) {
    return 0;
  }
  return Math.min(FIRST_WAIT_MS * 2 ** (failedAttempts - PIN_FREE_ATTEMPTS), MAX_WAIT_MS);
}

/**
 * Time left until `lockedUntil`. A value further away than the longest wait
 * means the phone's clock was moved back, so it counts as over: otherwise the
 * owner could be kept out for days.
 */
export function remainingPinWaitMs(lockedUntil: number | null, now: number): number {
  const remaining = (lockedUntil ?? 0) - now;
  return remaining > 0 && remaining <= MAX_WAIT_MS ? remaining : 0;
}

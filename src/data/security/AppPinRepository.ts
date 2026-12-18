/** The saved Metriqo PIN. Only a salted hash is kept, never the PIN itself. */
export interface AppPinRecord {
  pinHash: string;
  pinSalt: string;
  /** Wrong PINs in a row. Saved, so restarting the app doesn't reset it. */
  failedAttempts: number;
  /** Epoch ms before which no PIN is accepted; null when there is no wait. */
  lockedUntil: number | null;
}

/** The only door to the single-row `app_pin` table. */
export interface AppPinRepository {
  /** Null when no PIN is set. */
  get(): Promise<AppPinRecord | null>;
  /** Sets or replaces the PIN and clears the wrong-PIN count. */
  save(pin: { pinHash: string; pinSalt: string }): Promise<void>;
  recordAttempts(failedAttempts: number, lockedUntil: number | null): Promise<void>;
  delete(): Promise<void>;
}

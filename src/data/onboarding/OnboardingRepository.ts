/**
 * Whether this device has finished the first-run welcome tour. Stored on the
 * device-only `app_settings` row, so it is never part of a backup/restore.
 */
export interface OnboardingRepository {
  /**
   * True once the tour was finished or skipped. An install that already has
   * business data from before this feature existed also counts as finished
   * (and is marked so), so updating the app never interrupts existing users.
   */
  isCompleted(): Promise<boolean>;
  markCompleted(): Promise<void>;
}

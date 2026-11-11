import type { ThemePreference } from '@/domain/theme/types';

/** The Appearance choice, on the device-only `app_settings` row (never part of a backup). */
export interface ThemeRepository {
  /** The saved choice, or null when the user never picked one. */
  getPreference(): Promise<ThemePreference | null>;
  savePreference(preference: ThemePreference): Promise<void>;
}

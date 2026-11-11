/** The user's Appearance choice. `system` follows the device's Light/Dark setting live. */
export type ThemePreference = 'light' | 'dark' | 'system';

export type ColorScheme = 'light' | 'dark';

/** Fresh installs (and anyone who never picked one) follow the device. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = 'system';

export const THEME_PREFERENCE_OPTIONS: readonly { value: ThemePreference; label: string; description: string }[] = [
  { value: 'system', label: 'System default', description: 'Match your phone’s setting' },
  { value: 'light', label: 'Light', description: 'Always use the light look' },
  { value: 'dark', label: 'Dark', description: 'Always use the dark look' },
];

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** The scheme to draw with. An unknown device scheme counts as light. */
export function resolveColorScheme(preference: ThemePreference, deviceScheme: string | null | undefined): ColorScheme {
  if (preference === 'system') {
    return deviceScheme === 'dark' ? 'dark' : 'light';
  }
  return preference;
}

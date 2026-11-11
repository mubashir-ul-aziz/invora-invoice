import { Appearance } from 'react-native';
import { create } from 'zustand';

import { getThemeRepository } from '@/data/container';
import type { ThemeRepository } from '@/data/theme/ThemeRepository';
import { DEFAULT_THEME_PREFERENCE, type ThemePreference } from '@/domain/theme/types';

interface ThemeState {
  /** The single source of truth for the Appearance choice. The live device scheme comes from `useColorScheme()`. */
  preference: ThemePreference;
  load: () => Promise<void>;
  setPreference: (preference: ThemePreference) => Promise<void>;
}

/**
 * Tells the native side which scheme to use, so system UI the app doesn't
 * draw (alerts, date pickers, the keyboard) matches the in-app choice.
 * `unspecified` hands control back to the device setting.
 */
function applyToNative(preference: ThemePreference) {
  try {
    Appearance.setColorScheme(preference === 'system' ? 'unspecified' : preference);
  } catch {
    // Not available (e.g. tests/web) — the app's own screens still follow the choice.
  }
}

export function createThemeStore(repository?: ThemeRepository) {
  const repo = () => repository ?? getThemeRepository();
  return create<ThemeState>((set, get) => ({
    preference: DEFAULT_THEME_PREFERENCE,

    load: async () => {
      let preference = DEFAULT_THEME_PREFERENCE;
      try {
        preference = (await repo().getPreference()) ?? DEFAULT_THEME_PREFERENCE;
      } catch {
        // Fall back to following the device.
      }
      applyToNative(preference);
      set({ preference });
    },

    setPreference: async (preference) => {
      const previous = get().preference;
      if (preference === previous) {
        return;
      }
      applyToNative(preference);
      set({ preference });
      try {
        await repo().savePreference(preference);
      } catch (err) {
        applyToNative(previous);
        set({ preference: previous });
        throw err;
      }
    },
  }));
}

export const useThemeStore = createThemeStore();

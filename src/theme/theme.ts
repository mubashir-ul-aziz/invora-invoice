import { StyleSheet, useColorScheme } from 'react-native';

import { resolveColorScheme, type ColorScheme } from '@/domain/theme/types';
import { useThemeStore } from '@/state/themeStore';

import { darkColors, lightColors, type ThemeColors } from './colors';

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
}

const LIGHT_THEME: Theme = { scheme: 'light', colors: lightColors };
const DARK_THEME: Theme = { scheme: 'dark', colors: darkColors };

export function getTheme(scheme: ColorScheme): Theme {
  return scheme === 'dark' ? DARK_THEME : LIGHT_THEME;
}

/**
 * The active theme: the user's Light / Dark choice, or the device's live
 * setting for System Default (`useColorScheme` re-renders on change, no
 * restart). Returns one of two constant objects, so a component only
 * re-renders when the resolved scheme actually flips.
 */
export function useTheme(): Theme {
  const preference = useThemeStore((state) => state.preference);
  const deviceScheme = useColorScheme();
  return getTheme(resolveColorScheme(preference, deviceScheme));
}

type NamedStyles<T> = StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * Themed replacement for a module-level `StyleSheet.create`. Write the styles
 * once against `colors`; the returned hook gives the sheet for the active
 * theme. Each palette's sheet is built once and cached, so switching themes
 * never re-creates styles on every render.
 *
 *   const useStyles = makeStyles((colors) => ({ title: { color: colors.text } }));
 *   function Title() { const styles = useStyles(); … }
 */
export function makeStyles<T extends NamedStyles<T>>(
  factory: (colors: ThemeColors) => T & NamedStyles<any>, // eslint-disable-line @typescript-eslint/no-explicit-any
): () => T {
  const cache = new Map<ThemeColors, T>();
  return function useStyles(): T {
    const { colors } = useTheme();
    let styles = cache.get(colors);
    if (!styles) {
      styles = StyleSheet.create(factory(colors));
      cache.set(colors, styles);
    }
    return styles;
  };
}

/**
 * Like `makeStyles`, for theme-dependent values that aren't a style sheet
 * (e.g. a status → color map). Built once per palette.
 */
export function makeThemed<T>(factory: (colors: ThemeColors) => T): () => T {
  const cache = new Map<ThemeColors, T>();
  return function useThemed(): T {
    const { colors } = useTheme();
    let value = cache.get(colors);
    if (value === undefined) {
      value = factory(colors);
      cache.set(colors, value);
    }
    return value;
  };
}

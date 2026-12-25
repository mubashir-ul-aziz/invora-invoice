import { Platform } from 'react-native';

/**
 * Metriqo's design tokens — "Kinetic Ledger": professional, minimal, financial-
 * app UI with generous but controlled spacing, subtle borders, and restrained
 * cards. Two palettes with identical keys: `lightColors` and `darkColors`.
 * Screens never import a palette directly — they read the active one through
 * `useTheme()` / `makeStyles()` in `@/theme/theme`, which follows the user's
 * Light / Dark / System Default choice.
 */
export const lightColors = {
  background: '#F5F6FA',
  surface: '#FFFFFF',
  /** A faint, slightly raised surface for a card nested inside another card (e.g. a stat tile inside a summary card). */
  surfaceAlt: '#F8FAFC',

  primary: '#2563EB',
  /** Pressed/active state of `primary` — used for pressed buttons and active tab/segment fills. */
  primaryDark: '#1D4ED8',
  primaryText: '#FFFFFF',
  /** A light tint of `primary` for badges/pills/icon chips on a primary-adjacent surface (e.g. "MOST POPULAR", the current-plan pill). */
  primarySurface: '#EFF4FF',

  text: '#171923',
  textMuted: '#5B6270',
  /** Faintest text — captions, fine print, disabled labels. */
  textFaint: '#94A0B8',

  border: '#E2E5EC',
  /** A slightly stronger border for an emphasized/selected card outline. */
  borderStrong: '#C7CEDC',
  /** Decorative only (dots, skeleton bars) — too faint for text (1.6:1). Use `placeholderText` or `textMuted` for words. */
  placeholder: '#C8CCD6',
  /** Input placeholder text: lighter than entered text but ≥ 4.5:1 on `surface` and `background` (WCAG AA). */
  placeholderText: '#687080',

  danger: '#C0362C',
  dangerBg: '#FBE4E2',
  /** Stronger danger tint — borders/buttons inside a `dangerBg` card. */
  dangerBorder: '#F5C6C1',
  success: '#1E7B41',
  successBg: '#E3F3E8',
  warning: '#8A6D1D',
  warningBg: '#FFF3D6',

  /** The muted slate used for locked/restricted content — deliberately calmer than `danger` (a plan limitation is not an error). */
  locked: '#5B6270',
  lockedBg: '#EEF0F5',

  /** Category tints for icon chips/avatars (item pricing method, payment method, customer initials). `onTint*` is the matching foreground. */
  tintBlue: '#E5EEFF',
  tintSky: '#D3E4FE',
  tintSlate: '#DAE2FD',
  onTintSlate: '#3F465C',
  tintGreen: '#DBFCEC',
  onTintGreen: '#006243',
  tintNavy: '#DCE9FF',
  onTintNavy: '#003EA8',

  /** `boxShadow` values, applied through `surfaces` in `./surfaces` — navy, so they sit with the blue-grey palette. Empty = no shadow. */
  shadowCard: '0px 1px 2px rgba(15, 23, 42, 0.04), 0px 2px 8px rgba(15, 23, 42, 0.05)',
  shadowFloating: '0px 4px 12px rgba(15, 23, 42, 0.14)',
  shadowModal: '0px 12px 32px rgba(15, 23, 42, 0.18)',
};

export type ThemeColors = typeof lightColors;

/** Same meaning per key as `lightColors`, tuned for contrast on dark surfaces. */
export const darkColors: ThemeColors = {
  background: '#0F1115',
  surface: '#1F232B',
  surfaceAlt: '#272C36',

  primary: '#5B8DF6',
  primaryDark: '#3F73E3',
  primaryText: '#FFFFFF',
  primarySurface: '#1B2945',

  text: '#ECEEF3',
  textMuted: '#A7AEBC',
  textFaint: '#6F7788',

  border: '#343A46',
  borderStrong: '#464E5D',
  placeholder: '#5E6575',
  placeholderText: '#8D95A4',

  danger: '#F2766B',
  dangerBg: '#3B1F1D',
  dangerBorder: '#5C2D29',
  success: '#53C783',
  successBg: '#16301F',
  warning: '#E9C463',
  warningBg: '#362D15',

  locked: '#A7AEBC',
  lockedBg: '#2B303B',

  tintBlue: '#1B2945',
  tintSky: '#1D2C48',
  tintSlate: '#262C3D',
  onTintSlate: '#BAC3DC',
  tintGreen: '#15301F',
  onTintGreen: '#6FD6A0',
  tintNavy: '#1A2741',
  onTintNavy: '#8DB4FF',

  // A dark shadow can't show on a near-black background, so cards and dialogs rely on their border.
  shadowCard: '',
  shadowFloating: '0px 4px 16px rgba(0, 0, 0, 0.5)',
  shadowModal: '',
};

/** 4px-based spacing scale. Existing screens mostly use literal numbers in their own `StyleSheet.create` — this is for new/refined code, not a required migration. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Corner-radius scale, matching the radii already in common use across the app's cards/buttons/pills. */
/**
 * Smallest comfortable tap area for any interactive control: 44 pt on iOS
 * (Apple HIG), 48 dp on Android (Material). Applied as a real size, not
 * `hitSlop`, wherever controls sit close together, so neighbouring hit areas
 * never overlap.
 */
export const MIN_TOUCH_TARGET = Platform.OS === 'ios' ? 44 : 48;

/** Visible size of the small edit/delete icon buttons stacked on the right edge of list cards. */
export const ICON_ACTION_SIZE = 20;

/**
 * Invisible tap margin for a pair of `ICON_ACTION_SIZE` buttons stacked `spacing.sm` apart. Each button reaches
 * 12 px outward (the card's padding, so it stays inside the card) but only half the gap toward its neighbour, so
 * the two hit areas meet and never overlap: Delete can't be hit when aiming for Edit.
 */
export function actionHitSlop(position: 'top' | 'bottom') {
  const outer = 12;
  const inner = spacing.sm / 2;
  return {
    top: position === 'top' ? outer : inner,
    bottom: position === 'bottom' ? outer : inner,
    left: outer,
    right: outer,
  };
}

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

/** Type scale. `weight` is a valid React Native `fontWeight`. */
export const typography = {
  h1: { fontSize: 24, lineHeight: 30, weight: '800' as const },
  h2: { fontSize: 18, lineHeight: 24, weight: '700' as const },
  h3: { fontSize: 15, lineHeight: 20, weight: '700' as const },
  body: { fontSize: 14, lineHeight: 20, weight: '400' as const },
  bodyBold: { fontSize: 14, lineHeight: 20, weight: '600' as const },
  caption: { fontSize: 12, lineHeight: 16, weight: '500' as const },
  label: { fontSize: 11, lineHeight: 14, weight: '700' as const },
} as const;

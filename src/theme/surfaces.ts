import type { ViewStyle } from 'react-native';

import { radius, type ThemeColors } from './colors';

/**
 * The app's surface levels: border, shadow and corner radius in one place.
 * Spread one first inside `makeStyles`, so the style's own keys (and a
 * selected state's blue border) still win:
 *
 *   card: { ...surfaces.card(colors), padding: 16 }
 *
 * `boxShadow` rather than `elevation`, so iOS and Android draw the same
 * shadow. Android 8.1 and older skip it; the border still outlines the card.
 */

/** `{ boxShadow }`, or nothing for a palette whose token is empty (dark cards and dialogs use a border alone). */
function shadow(boxShadow: string): Pick<ViewStyle, 'boxShadow'> {
  return boxShadow ? { boxShadow } : {};
}

function outline(colors: ThemeColors) {
  return { borderWidth: 1, borderColor: colors.border };
}

export const surfaces = {
  /** Border only: inputs, search pills, secondary buttons. Sets no fill or radius. */
  flat: (colors: ThemeColors) => outline(colors),

  /** Cards and tiles. */
  card: (colors: ThemeColors) => ({
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    ...outline(colors),
    ...shadow(colors.shadowCard),
  }),

  /** A card-level row in a list. */
  row: (colors: ThemeColors) => ({
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...outline(colors),
    ...shadow(colors.shadowCard),
  }),

  /** The card shadow alone, for a raised part of a control (e.g. the active tab). */
  raised: (colors: ThemeColors) => shadow(colors.shadowCard),

  /** Shadow only: floating buttons, menus, toasts. Menus and toasts also add `flat`. */
  floating: (colors: ThemeColors) => shadow(colors.shadowFloating),

  /** Centred dialogs: a large shadow in light, a border in dark. */
  modal: (colors: ThemeColors) => ({
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    ...(colors.shadowModal ? shadow(colors.shadowModal) : outline(colors)),
  }),
};

import { Feather } from '@expo/vector-icons';
import React from 'react';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { Glyph, type GlyphName } from '@/components/shared/CurrencyIcon';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  /**
   * `primary` — the one solid blue call-to-action on a screen.
   * `secondary` (default) — outlined/white, for other actions of equal weight.
   * `outline` — a 1px blue border and blue label, for a second choice under the primary one.
   * `text` — no fill or border, for low-emphasis actions (e.g. "Try again").
   */
  variant?: 'primary' | 'secondary' | 'outline' | 'text';
  /** Optional leading icon (Feather glyph name, or `'currency'` for the current currency's symbol — see `CurrencyIcon`), for icon+text buttons. */
  icon?: GlyphName;
  /** `large` — a full-width, taller button (min 52pt) for simple screens where the action is the main thing to do. */
  size?: 'default' | 'large';
}

export function ActionButton({ label, onPress, disabled, testID, variant = 'secondary', icon, size = 'default' }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const iconColor = variant === 'primary' ? colors.primaryText : variant === 'text' || variant === 'outline' ? colors.primary : colors.text;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && styles.secondary,
        variant === 'outline' && styles.outline,
        variant === 'text' && styles.text,
        size === 'large' && styles.large,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {!!icon && <Glyph name={icon} size={size === 'large' ? 18 : 15} color={iconColor} style={styles.icon} />}
      <Text
        style={[
          variant === 'primary' ? styles.primaryLabel : variant === 'text' || variant === 'outline' ? styles.textLabel : styles.secondaryLabel,
          size === 'large' && styles.largeLabel,
        ]}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

const useStyles = makeStyles((colors) => ({
  button: {
    flexDirection: 'row',
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 88,
    minHeight: 40,
  },
  primary: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  outline: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  text: { minWidth: 0, paddingHorizontal: 8, backgroundColor: 'transparent' },
  large: { alignSelf: 'stretch', minHeight: 52, paddingVertical: 14, borderRadius: 12 },
  largeLabel: { fontSize: 16 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  icon: { marginRight: 6 },
  primaryLabel: { color: colors.primaryText, fontWeight: '600', fontSize: 14 },
  secondaryLabel: { color: colors.text, fontWeight: '600', fontSize: 14 },
  textLabel: { color: colors.primary, fontWeight: '600', fontSize: 14 },
}));

import { Feather } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { radius, spacing } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

export interface BottomAction {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Optional leading icon (Feather glyph name). */
  icon?: keyof typeof Feather.glyphMap;
  testID?: string;
  /** Defaults to `label`; set it when the label changes while busy (e.g. "Saving…") so the button keeps a stable name. */
  accessibilityLabel?: string;
}

interface Props {
  /** The screen's main call-to-action (Save, Create, Record…). Full width when there's no `secondary`. */
  primary: BottomAction;
  /**
   * A lesser action shown to the left of `primary` — Cancel by default, a
   * Cancel filled with the app background colour with `tone: 'muted'`, or a
   * destructive one with `tone: 'danger'`.
   */
  secondary?: BottomAction & { tone?: 'neutral' | 'muted' | 'danger' };
  /** Optional content shown above the buttons, e.g. a running totals summary. */
  children?: React.ReactNode;
  testID?: string;
}

/**
 * The fixed action bar at the bottom of every screen that hides the main tab
 * bar (create/edit forms and the invoice flow — see `hasBottomActionBar` in
 * `navigation/tabs.ts`). Pass it as `KeyboardAvoidingScreen`'s `footer` so it
 * stays put while only the content above it scrolls, and rides up with the
 * keyboard. The bottom safe-area inset below it is filled by `MainTabBar`'s
 * spacer, which matches this bar's surface colour.
 */
export function BottomActionBar({ primary, secondary, children, testID }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.bar} testID={testID}>
      {children}
      <View style={styles.row}>
        {secondary && (
          <BarButton
            action={secondary}
            style={
              secondary.tone === 'danger'
                ? styles.danger
                : secondary.tone === 'muted'
                  ? styles.muted
                  : styles.secondary
            }
            color={secondary.tone === 'danger' ? colors.danger : colors.text}
          />
        )}
        <BarButton action={primary} style={styles.primary} color={colors.primaryText} />
      </View>
    </View>
  );
}

function BarButton({ action, style, color }: { action: BottomAction; style: object; color: string }) {
  const styles = useStyles();
  const { label, onPress, disabled, icon, testID, accessibilityLabel = label } = action;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.button, style, disabled && styles.disabled, pressed && !disabled && styles.pressed]}
    >
      {!!icon && <Feather name={icon} size={18} color={color} />}
      {/* Up to two lines inside a min-height button, so a long amount ("Save & Issue Invoice ($1,049,999,998.99)") or a larger system text size wraps instead of being cut off (BUG-18). */}
      <Text style={[styles.label, { color }]} numberOfLines={2}>
        {label}
      </Text>
    </PressableScale>
  );
}

const useStyles = makeStyles((colors) => ({
  bar: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  row: { flexDirection: 'row', gap: 10 },
  button: {
    minHeight: 48,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  primary: { flex: 2, backgroundColor: colors.primary },
  secondary: { flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  muted: { flex: 1, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border },
  danger: { flex: 1, backgroundColor: colors.dangerBg },
  disabled: { opacity: 0.6 },
  pressed: { opacity: 0.75 },
  label: { fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
}));

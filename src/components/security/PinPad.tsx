import { Feather } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import { View } from 'react-native';

import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';
import { PIN_LENGTH } from '@/domain/security/pin';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  title: string;
  subtitle?: string;
  error?: string | null;
  disabled?: boolean;
  /** Called with the 4 digits as soon as the last one is tapped. The pad then empties itself for the next entry. */
  onComplete: (pin: string) => void | Promise<void>;
}

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

/** Four dots and a number pad. Its own pad, not the keyboard, so the digits are never shown, suggested or remembered by a keyboard app. */
export function PinPad({ title, subtitle, error, disabled, onComplete }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  // A ref, so two taps faster than a re-render both count.
  const digits = useRef('');
  const busy = useRef(false);
  const [count, setCount] = useState(0);

  const update = (next: string) => {
    digits.current = next;
    setCount(next.length);
  };

  const press = async (digit: string) => {
    if (disabled || busy.current) {
      return;
    }
    update(digits.current + digit);
    if (digits.current.length < PIN_LENGTH) {
      return;
    }
    busy.current = true;
    try {
      await onComplete(digits.current);
    } finally {
      busy.current = false;
      update('');
    }
  };

  const backspace = () => {
    if (!busy.current) {
      update(digits.current.slice(0, -1));
    }
  };

  const key = (digit: string) => (
    <PressableScale
      key={digit}
      accessibilityRole="button"
      accessibilityLabel={digit}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => press(digit)}
      testID={`pin-key-${digit}`}
      style={({ pressed }) => [styles.key, styles.digitKey, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Text style={styles.keyText}>{digit}</Text>
    </PressableScale>
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      <View style={styles.dots} accessible accessibilityLabel={`${count} of ${PIN_LENGTH} digits entered`} testID="pin-dots">
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <View key={index} style={[styles.dot, index < count && styles.dotFilled]} />
        ))}
      </View>
      {/* Always takes up its line, so the pad doesn't jump when an error appears. */}
      <Text style={styles.error} accessibilityLiveRegion="polite" testID="pin-error">
        {error ?? ' '}
      </Text>
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map(key)}
        </View>
      ))}
      <View style={styles.row}>
        <View style={styles.key} />
        {key('0')}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Delete last digit"
          disabled={disabled}
          onPress={backspace}
          testID="pin-key-backspace"
          style={({ pressed }) => [styles.key, disabled && styles.disabled, pressed && styles.pressed]}
        >
          <Feather name="delete" size={22} color={colors.text} />
        </PressableScale>
      </View>
    </View>
  );
}

const KEY_SIZE = 60;

const useStyles = makeStyles((colors) => ({
  container: { alignItems: 'center', gap: 10 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text, textAlign: 'center' },
  subtitle: { fontSize: 13, lineHeight: 18, color: colors.textMuted, textAlign: 'center', maxWidth: 320 },
  dots: { flexDirection: 'row', gap: 16, marginTop: 8 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.textMuted },
  dotFilled: { backgroundColor: colors.primary, borderColor: colors.primary },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 18 },
  key: { width: KEY_SIZE, height: KEY_SIZE, borderRadius: KEY_SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  digitKey: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  keyText: { fontSize: 22, fontWeight: '600', color: colors.text },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.6 },
}));

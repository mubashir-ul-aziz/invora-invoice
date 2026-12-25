import React from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';

import { useAnimatedTo } from '@/lib/useAnimatedTo';
import { makeStyles } from '@/theme/theme';

interface Props {
  checked: boolean;
  disabled?: boolean;
  /** Makes the switch itself tappable. Leave it out when the switch only shows the state of a row that is tappable as a whole (`FieldToggleRow`). */
  onToggle?: (next: boolean) => void;
  /** Required with `onToggle`: what the switch turns on, e.g. "Active payment method". */
  accessibilityLabel?: string;
  testID?: string;
}

const SWITCH_WIDTH = 42;
const SWITCH_HEIGHT = 24;
const THUMB_SIZE = 18;
const THUMB_TRAVEL = SWITCH_WIDTH - THUMB_SIZE - 4;

/**
 * The app's on/off switch: a primary-coloured pill when on, the background colour when off. Drawn in plain views
 * rather than RN `Switch`, so it looks the same on iOS, Android and web. `FieldToggleRow` uses it as its visual;
 * with `onToggle` it is a tappable switch of its own (e.g. the Active switch in the payment method sheet).
 */
export function ToggleSwitch({ checked, disabled, onToggle, accessibilityLabel, testID }: Props) {
  const styles = useStyles();
  const progress = useAnimatedTo(checked ? 1 : 0);
  const track = (
    <View style={[styles.switch, disabled && styles.switchDisabled]} testID={onToggle ? undefined : testID}>
      {/* The "on" colour fades in over the "off" track while the thumb slides. */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.switchOn, { opacity: progress }]} />
      <Animated.View style={[styles.switchThumb, { transform: [{ translateX: Animated.multiply(progress, THUMB_TRAVEL) }] }]} />
    </View>
  );
  if (!onToggle) {
    return track;
  }
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onToggle(!checked)}
      hitSlop={10}
      style={({ pressed }) => pressed && !disabled && styles.pressed}
      testID={testID}
    >
      {track}
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  switch: {
    width: SWITCH_WIDTH,
    height: SWITCH_HEIGHT,
    borderRadius: SWITCH_HEIGHT / 2,
    backgroundColor: colors.background,
    padding: 2,
    flexShrink: 0,
  },
  switchOn: { backgroundColor: colors.primary, borderRadius: SWITCH_HEIGHT / 2 },
  switchDisabled: { opacity: 0.85 },
  switchThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.7 },
}));

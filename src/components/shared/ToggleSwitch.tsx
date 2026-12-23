import React from 'react';
import { Pressable, View } from 'react-native';

import { makeStyles } from '@/theme/theme';

interface Props {
  checked: boolean;
  disabled?: boolean;
  /** Makes the switch itself tappable. Leave it out when the switch only shows the state of a row that is tappable as a whole (`FieldToggleRow`). */
  onToggle?: (next: boolean) => void;
  /** Required with `onToggle`: what the switch turns on, e.g. "Default payment method". */
  accessibilityLabel?: string;
  testID?: string;
}

const SWITCH_WIDTH = 42;
const SWITCH_HEIGHT = 24;
const THUMB_SIZE = 18;

/**
 * The app's on/off switch: a primary-coloured pill when on, the background colour when off. Drawn in plain views
 * rather than RN `Switch`, so it looks the same on iOS, Android and web. `FieldToggleRow` uses it as its visual;
 * with `onToggle` it is a tappable switch of its own (e.g. the Default switch in the payment method sheet).
 */
export function ToggleSwitch({ checked, disabled, onToggle, accessibilityLabel, testID }: Props) {
  const styles = useStyles();
  const track = (
    <View style={[styles.switch, checked && styles.switchOn, disabled && styles.switchDisabled]} testID={onToggle ? undefined : testID}>
      <View style={[styles.switchThumb, checked && styles.switchThumbOn]} />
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
  switchOn: { backgroundColor: colors.primary },
  switchDisabled: { opacity: 0.85 },
  switchThumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: colors.surface,
  },
  switchThumbOn: { transform: [{ translateX: SWITCH_WIDTH - THUMB_SIZE - 4 }] },
  pressed: { opacity: 0.7 },
}));

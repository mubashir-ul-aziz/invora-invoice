import React from 'react';
import { Pressable, View } from 'react-native';
import { MAX_FONT_SCALE_TIGHT, Text } from '@/components/shared/ScaledText';

import { SlidingHighlight } from '@/components/shared/SlidingHighlight';
import { makeStyles } from '@/theme/theme';

interface Props<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Buttons get `${testID}-${value}`. */
  testID: string;
}

/**
 * The two-option tab switch behind both the Unit Price / Total Item Price
 * toggle and the Calculate / Enter Total measurement toggle — one component,
 * so the two controls always look and behave identically.
 */
export function SegmentedToggle<T extends string>({ options, value, onChange, testID }: Props<T>) {
  const styles = useStyles();
  return (
    <View style={styles.toggle} testID={testID}>
      <SlidingHighlight index={options.findIndex((option) => option.value === value)} count={options.length} inset={3} gap={3} style={styles.highlight} />
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            testID={`${testID}-${option.value}`}
            onPress={() => onChange(option.value)}
            style={styles.option}
          >
            <Text maxFontSizeMultiplier={MAX_FONT_SCALE_TIGHT} style={[styles.optionText, selected && styles.optionTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  toggle: { flexDirection: 'row', backgroundColor: colors.background, borderRadius: 10, padding: 3, gap: 3 },
  option: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 8 },
  highlight: { backgroundColor: colors.primary, borderRadius: 8 },
  optionText: { fontSize: 13, fontWeight: '600', color: colors.text },
  optionTextSelected: { color: colors.primaryText },
}));

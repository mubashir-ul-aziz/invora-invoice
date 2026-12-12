import React from 'react';
import { View, type TextInputProps } from 'react-native';
import { Text, TextInput } from '@/components/shared/ScaledText';

import { acceptDecimalKeystroke } from '@/domain/shared/numericLimits';
import { MIN_TOUCH_TARGET } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props extends TextInputProps {
  label: string;
  error?: string;
  testID?: string;
}

/** Textarea-style fields (`multiline`) always show room for at least this many lines, even with no `numberOfLines` override. */
const MIN_MULTILINE_LINES = 3;
const LINE_HEIGHT = 20;

/**
 * Spread onto a visible label `Text` whose input already carries that name
 * as its `accessibilityLabel`, so TalkBack/VoiceOver read the field once
 * ("Quantity, required, edit text") instead of the label and then an
 * unnamed "edit text" (BUG-09).
 */
export const hiddenFromScreenReader = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/**
 * The spoken name for a field: its visible label with the trailing " *"
 * required marker turned into words — `"Quantity *"` → `"Quantity, required"`.
 */
export function accessibleFieldName(label: string): string {
  const trimmed = label.trim();
  const required = /\s*\*$/.test(trimmed);
  const name = trimmed.replace(/\s*\*$/, '');
  return required ? `${name}, required` : name;
}

/**
 * Labelled text input. The input itself is the accessible element: its name
 * comes from `label` (or an explicit `accessibilityLabel` when a wrapper
 * draws its own visible label and passes `label=""`), a validation error is
 * exposed as its hint and announced when it appears, and a non-editable field
 * is reported as disabled (BUG-09).
 */
export function FormField({ label, error, testID, style, accessibilityLabel, accessibilityHint, accessibilityState, ...inputProps }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const minLines = inputProps.multiline
    ? Math.max(inputProps.numberOfLines ?? 0, MIN_MULTILINE_LINES)
    : undefined;
  const spokenName = accessibilityLabel ?? (label ? accessibleFieldName(label) : undefined);
  const disabled = inputProps.editable === false;
  // Decimal inputs ignore a typed third decimal digit (M-09); the schemas enforce the same 2-place rule.
  const { onChangeText } = inputProps;
  const handleChangeText =
    inputProps.keyboardType === 'decimal-pad' && onChangeText
      ? (next: string) => onChangeText(acceptDecimalKeystroke(inputProps.value ?? '', next))
      : onChangeText;
  return (
    <View style={styles.container}>
      {!!label && (
        <Text style={styles.label} {...hiddenFromScreenReader}>
          {label}
        </Text>
      )}
      <TextInput
        {...inputProps}
        onChangeText={handleChangeText}
        testID={testID}
        accessibilityLabel={spokenName}
        accessibilityHint={error ?? accessibilityHint}
        accessibilityState={{ ...accessibilityState, disabled }}
        placeholderTextColor={colors.placeholderText}
        style={[
          styles.input,
          inputProps.multiline && [styles.multilineInput, { minHeight: minLines! * LINE_HEIGHT + 20 }],
          !!error && styles.inputError,
          style,
        ]}
      />
      {!!error && (
        <Text style={styles.error} testID={testID ? `${testID}-error` : undefined} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  input: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  multilineInput: { textAlignVertical: 'top' },
  inputError: { borderColor: colors.danger },
  error: { fontSize: 12, color: colors.danger },
}));

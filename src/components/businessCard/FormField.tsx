import React from 'react';
import { PixelRatio, View, useWindowDimensions, type TextInputProps } from 'react-native';
import { MAX_FONT_SCALE, Text, TextInput } from '@/components/shared/ScaledText';

import { acceptDecimalKeystroke } from '@/domain/shared/numericLimits';
import { MIN_TOUCH_TARGET } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props extends TextInputProps {
  label: string;
  error?: string;
  testID?: string;
  /**
   * Textareas only (`multiline`): the typed text gets a fixed line height, the placeholder is drawn with exactly the
   * same font size, line height and padding, and the minimum height is exactly `MIN_MULTILINE_LINES` (or
   * `numberOfLines`) of those lines. Needed because Android draws a native placeholder without the input's `lineHeight`.
   */
  placeholderMatchesText?: boolean;
}

/** Textarea-style fields (`multiline`) always show room for at least this many lines, even with no `numberOfLines` override. */
const MIN_MULTILINE_LINES = 3;
const LINE_HEIGHT = 20;
const INPUT_FONT_SIZE = 15;
const INPUT_PADDING_H = 12;
const INPUT_PADDING_V = 10;
const INPUT_BORDER = 1;
/** Spare pixels under a `placeholderMatchesText` textarea's minimum lines, so filling the last line doesn't grow it. */
const TEXTAREA_SLACK = 4;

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
export function FormField({
  label,
  error,
  testID,
  style,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  placeholderMatchesText = false,
  ...inputProps
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const textarea = placeholderMatchesText && !!inputProps.multiline;
  // One line as the phone draws it: the line height grows with the (capped) font-size setting, and Android rounds
  // each line up to whole pixels.
  const textareaLine =
    Math.ceil(PixelRatio.getPixelSizeForLayoutSize(LINE_HEIGHT * Math.min(fontScale, MAX_FONT_SCALE))) / PixelRatio.get();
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
      {textarea ? (
        <View>
          <TextInput
            {...inputProps}
            // Drawn below instead, so it gets the same line height as the typed text.
            placeholder={undefined}
            onChangeText={handleChangeText}
            testID={testID}
            accessibilityLabel={spokenName}
            accessibilityHint={error ?? accessibilityHint ?? inputProps.placeholder}
            accessibilityState={{ ...accessibilityState, disabled }}
            style={[
              styles.input,
              styles.multilineInput,
              styles.textareaText,
              // N lines as the phone draws them, plus a few pixels so typing the last of them never grows the box.
              { minHeight: minLines! * textareaLine + 2 * (INPUT_PADDING_V + INPUT_BORDER) + TEXTAREA_SLACK },
              !!error && styles.inputError,
              style,
            ]}
          />
          {!!inputProps.placeholder && !inputProps.value && !inputProps.defaultValue && (
            <Text
              style={[styles.textareaText, styles.textareaPlaceholder]}
              pointerEvents="none"
              testID={testID ? `${testID}-placeholder` : undefined}
              {...hiddenFromScreenReader}
            >
              {inputProps.placeholder}
            </Text>
          )}
        </View>
      ) : (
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
      )}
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
    borderWidth: INPUT_BORDER,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: INPUT_PADDING_H,
    paddingVertical: INPUT_PADDING_V,
    fontSize: INPUT_FONT_SIZE,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  multilineInput: { textAlignVertical: 'top' },
  // Shared by a `placeholderMatchesText` textarea's typed text and its placeholder, so both read the same.
  // No extra Android font padding, so every line (and the placeholder) is exactly `LINE_HEIGHT` tall.
  textareaText: { fontSize: INPUT_FONT_SIZE, lineHeight: LINE_HEIGHT, includeFontPadding: false },
  textareaPlaceholder: {
    position: 'absolute',
    top: INPUT_BORDER + INPUT_PADDING_V,
    left: INPUT_BORDER + INPUT_PADDING_H,
    right: INPUT_BORDER + INPUT_PADDING_H,
    color: colors.placeholderText,
  },
  inputError: { borderColor: colors.danger },
  error: { fontSize: 12, color: colors.danger },
}));

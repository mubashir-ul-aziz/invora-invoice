import React from 'react';
import { Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from 'react-native';

/**
 * How far text may grow with the phone's font-size setting.
 *
 * Without a limit, React Native follows the system setting all the way up
 * (Android reaches 2x), and rows, inputs and buttons laid out for normal text
 * overflow and overlap. Text still grows for people who use large fonts, just
 * not past what the layouts can hold. Tune these numbers here only.
 */
export const MAX_FONT_SCALE = 1.27;
/** For tight spots: tab bar labels, status badges, chips. */
export const MAX_FONT_SCALE_TIGHT = 1.15;

/**
 * Drop-in replacement for React Native's Text with the font-scale cap applied.
 * A `maxFontSizeMultiplier` passed by the caller still wins.
 */
export function Text({ maxFontSizeMultiplier = MAX_FONT_SCALE, ...props }: TextProps & { ref?: React.Ref<RNText> }) {
  return <RNText maxFontSizeMultiplier={maxFontSizeMultiplier} {...props} />;
}

/** Drop-in replacement for React Native's TextInput with the font-scale cap applied. */
export function TextInput({
  maxFontSizeMultiplier = MAX_FONT_SCALE,
  ...props
}: TextInputProps & { ref?: React.Ref<RNTextInput> }) {
  return <RNTextInput maxFontSizeMultiplier={maxFontSizeMultiplier} {...props} />;
}

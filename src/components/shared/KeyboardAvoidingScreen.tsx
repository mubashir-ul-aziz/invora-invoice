import React from 'react';
import { StyleSheet, View, type ScrollViewProps } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

type Props = ScrollViewProps & {
  children: React.ReactNode;
  /**
   * Fixed content below the scrolling area — the screen's `BottomActionBar`.
   * It never scrolls and never covers the content (the scroll area ends above
   * it). It stays at the bottom of the screen while the keyboard is open (the
   * keyboard draws over it); only the focused input is moved into view.
   */
  footer?: React.ReactNode;
};

/** Gap kept between the focused input and the top of the keyboard. */
const INPUT_KEYBOARD_GAP = 24;

/**
 * Scrollable form screen that keeps the focused input clear of the on-screen
 * keyboard: when the keyboard opens, the content scrolls just enough for the
 * focused input to sit above it. Nothing else moves — the footer stays put
 * under the keyboard.
 *
 * Every screen that pairs a form with a save/action button (CreateCustomerScreen,
 * EditItemScreen, RecordPaymentScreen, etc.) renders this instead of a bare
 * `ScrollView` — same props, plus `footer` for the fixed action bar. `style`
 * goes on the outer container (screen background/flex); everything else
 * (`contentContainerStyle`, `testID`, …) passes through to the inner
 * scroll view.
 */
export function KeyboardAvoidingScreen({
  children,
  style,
  footer,
  keyboardShouldPersistTaps = 'handled',
  ...scrollViewProps
}: Props) {
  return (
    <View style={[styles.flex, style]}>
      <KeyboardAwareScrollView
        style={styles.flex}
        bottomOffset={INPUT_KEYBOARD_GAP}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        {...scrollViewProps}
      >
        {children}
      </KeyboardAwareScrollView>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});

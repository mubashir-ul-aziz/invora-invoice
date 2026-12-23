import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, spacing } from '@/theme/colors';
import { makeStyles } from '@/theme/theme';

/** Default tallest a sheet may grow, as a share of the screen height. */
export const BOTTOM_SHEET_MAX_HEIGHT_RATIO = 0.77;

interface Props {
  visible: boolean;
  /** Backdrop tap and the Android back button. */
  onClose: () => void;
  /** Fixed at the top of the sheet, above the scrolling content (e.g. a title row with a switch). */
  header?: React.ReactNode;
  /** The sheet's body. Scrolls inside the sheet once the sheet reaches its maximum height. */
  children: React.ReactNode;
  /** Sticky at the bottom, below the scrolling content (e.g. a full-width `BottomActionBar`). Pads in the bottom safe area. */
  footer?: React.ReactNode;
  /** Tallest the sheet may grow, as a share of the screen height (0–1). Defaults to 77%. */
  maxHeightRatio?: number;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * A reusable bottom sheet for any content: the same look as the app's other sheets (`InvoiceLimitModal`,
 * `ContextualMenu`): a dimmed backdrop that closes on tap, a surface sheet with rounded top corners and a grab
 * handle, sliding up from the bottom. The sheet is as tall as its content up to `maxHeightRatio` of the screen;
 * beyond that only the body scrolls, while the `header` and the `footer` stay in place.
 */
export function BottomSheet({
  visible,
  onClose,
  header,
  children,
  footer,
  maxHeightRatio = BOTTOM_SHEET_MAX_HEIGHT_RATIO,
  accessibilityLabel,
  testID = 'bottom-sheet',
}: Props) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const maxHeight = Math.round(windowHeight * maxHeightRatio);

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close"
          testID={`${testID}-backdrop`}
        />
        <View
          style={[styles.sheet, { maxHeight }, !footer && { paddingBottom: insets.bottom + spacing.lg }]}
          accessibilityLabel={accessibilityLabel}
          testID={testID}
        >
          <View style={styles.handle} />
          {header ? <View style={styles.header}>{header}</View> : null}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            testID={`${testID}-scroll`}
          >
            {children}
          </ScrollView>
          {footer ? <View style={{ paddingBottom: insets.bottom }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  // Grows with its content, and shrinks (then scrolls) once the sheet hits its max height.
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
}));

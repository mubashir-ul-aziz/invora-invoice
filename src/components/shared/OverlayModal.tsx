import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { useReduceMotion } from '@/lib/useReduceMotion';

export const SHEET_OPEN_MS = 250;
export const SHEET_CLOSE_MS = 200;
const DIALOG_OPEN_MS = 180;
const DIALOG_CLOSE_MS = 140;
const DIALOG_START_SCALE = 0.95;

/**
 * Overlays still animating out. iOS can't present a modal while another one is up, so an overlay opened in the same
 * tap that closes another (e.g. the unit list's "Add custom unit") waits here until that one is gone.
 */
const closingOverlays = new Set<object>();
const waitingToOpen = new Set<() => void>();

function whenNoneClosing(open: () => void): () => void {
  if (closingOverlays.size === 0) {
    open();
    return () => {};
  }
  waitingToOpen.add(open);
  return () => {
    waitingToOpen.delete(open);
  };
}

function finishedClosing(id: object) {
  if (closingOverlays.delete(id) && closingOverlays.size === 0) {
    const waiting = [...waitingToOpen];
    waitingToOpen.clear();
    waiting.forEach((open) => open());
  }
}

interface Props {
  visible: boolean;
  /** Android back button, and a tap on the backdrop unless `dismissOnBackdrop` is off. */
  onClose: () => void;
  /** `sheet`: slides up from the bottom edge. `dialog`: fades in, growing slightly, in the centre. */
  variant: 'sheet' | 'dialog';
  /** Only the panel itself. The dimmed backdrop and the positioning come from here. */
  children: React.ReactNode;
  backdropColor?: string;
  dismissOnBackdrop?: boolean;
  backdropLabel?: string;
  backdropTestID?: string;
  /** Keeps the panel above the keyboard, for overlays with a text input. */
  avoidKeyboard?: boolean;
  /** Overrides where a `dialog` panel sits (e.g. a menu under the header). */
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The one animated base for the app's sheets and dialogs. The backdrop fades on its own while the panel moves, and
 * closing animates too: the last content shown stays in place, and ignores taps, until it is gone. With the device's
 * "reduce motion" setting on, the panel only fades.
 */
export function OverlayModal({
  visible,
  onClose,
  variant,
  children,
  backdropColor = 'rgba(15, 23, 42, 0.45)',
  dismissOnBackdrop = true,
  backdropLabel = 'Close',
  backdropTestID,
  avoidKeyboard = false,
  contentStyle,
  testID,
}: Props) {
  const reduceMotion = useReduceMotion();
  const { height: windowHeight } = useWindowDimensions();
  const [phase, setPhase] = useState<'closed' | 'open' | 'closing'>('closed');
  // Starts at the window height so the first frame, before the sheet is measured, is safely off screen.
  const [sheetHeight, setSheetHeight] = useState(windowHeight);
  const progress = useRef(new Animated.Value(0)).current;
  const overlayId = useRef({}).current;
  const isSheet = variant === 'sheet';

  // Callers often clear their data as they close, so keep showing what was there last.
  const lastChildren = useRef(children);
  if (visible) {
    lastChildren.current = children;
  }

  // A layout effect, so that when one tap closes this overlay and opens another, this one is registered as closing
  // before the other's (passive) effect below asks whether it may open.
  useLayoutEffect(() => {
    if (visible || phase === 'closed') {
      finishedClosing(overlayId);
    } else {
      closingOverlays.add(overlayId);
    }
  }, [visible, phase, overlayId]);
  // Its screen may be removed while it is still open or closing.
  useLayoutEffect(() => () => finishedClosing(overlayId), [overlayId]);

  useEffect(() => (visible ? whenNoneClosing(() => setPhase('open')) : undefined), [visible]);
  useEffect(() => {
    if (!visible && phase === 'open') {
      setPhase('closing');
    }
  }, [visible, phase]);

  useEffect(() => {
    if (phase === 'closed') {
      return;
    }
    const opening = phase === 'open';
    Animated.timing(progress, {
      toValue: opening ? 1 : 0,
      duration: opening ? (isSheet ? SHEET_OPEN_MS : DIALOG_OPEN_MS) : isSheet ? SHEET_CLOSE_MS : DIALOG_CLOSE_MS,
      easing: opening ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      // Not finished means it was reopened part-way.
      if (finished && !opening) {
        setPhase('closed');
      }
    });
  }, [phase, isSheet, progress]);

  if (phase === 'closed') {
    return null;
  }

  const content = visible ? children : lastChildren.current;
  const fade = { opacity: progress };
  const panel = isSheet ? (
    <View style={styles.sheetArea} pointerEvents="box-none">
      <Animated.View
        style={[
          styles.sheet,
          reduceMotion
            ? fade
            : { transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight, 0] }) }] },
        ]}
        onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
      >
        {content}
      </Animated.View>
    </View>
  ) : (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.dialogArea,
        contentStyle,
        fade,
        !reduceMotion && {
          transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [DIALOG_START_SCALE, 1] }) }],
        },
      ]}
    >
      {content}
    </Animated.View>
  );

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={() => visible && onClose()}>
      <View style={styles.fill} pointerEvents={visible ? 'auto' : 'none'} accessibilityViewIsModal testID={testID}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: backdropColor }, fade]}>
          {dismissOnBackdrop && (
            <Pressable
              style={styles.fill}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={backdropLabel}
              testID={backdropTestID}
            />
          )}
        </Animated.View>
        {avoidKeyboard ? (
          <KeyboardAvoidingView behavior="padding" style={styles.fill} pointerEvents="box-none">
            {panel}
          </KeyboardAvoidingView>
        ) : (
          panel
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheetArea: { flex: 1, justifyContent: 'flex-end' },
  // Shrinks so a tall sheet scrolls inside itself instead of growing past the top of the screen.
  sheet: { flexShrink: 1 },
  dialogArea: { flex: 1, justifyContent: 'center', padding: 24 },
});

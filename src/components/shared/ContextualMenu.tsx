import { Feather } from '@expo/vector-icons';
import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SHEET_CLOSE_MS, SHEET_OPEN_MS } from '@/components/shared/OverlayModal';
import { Text } from '@/components/shared/ScaledText';
import { useReduceMotion } from '@/lib/useReduceMotion';
import { MIN_TOUCH_TARGET, radius, spacing } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

/** One action in a screen's contextual (header ☰) menu. */
export interface ContextualMenuItem {
  /** Stable identity for this action on its screen (e.g. `'delete'`). */
  key: string;
  label: string;
  icon: keyof typeof Feather.glyphMap;
  /** The screen's existing handler. Runs once the sheet has closed, so its own confirmation dialog or navigation isn't fighting the sheet. */
  onPress: () => unknown;
  /** Red label/icon, grouped below a separator (e.g. Delete, Cancel invoice). */
  destructive?: boolean;
  /** Shown but not tappable — e.g. while the screen is already deleting. */
  disabled?: boolean;
  testID?: string;
}

/** The custom screen option `useContextualMenu` sets and `AppHeader` reads. */
export interface ContextualMenuScreenOptions {
  contextualMenu?: ContextualMenuItem[];
}

/** The contextual menu a screen registered via `useContextualMenu`, if any. */
export function contextualMenuFromOptions(options: NativeStackNavigationOptions): ContextualMenuItem[] | undefined {
  return (options as NativeStackNavigationOptions & ContextualMenuScreenOptions).contextualMenu;
}

/**
 * Registers a screen's secondary actions (Edit, Share, Duplicate, Delete, …)
 * with the shared header, which shows them behind a ☰ icon to the right of
 * the profile icon (see `AppHeader`). Call it unconditionally, before any
 * early return; pass `[]` while the screen has nothing to act on (loading,
 * not found), which hides the icon.
 *
 * The header is only updated when the menu's *shape* changes (keys, labels,
 * icons, disabled/destructive flags) — not on every render — and each item's
 * `onPress` always calls the screen's latest handler, so handlers can close
 * over fresh state without re-registering.
 */
export function useContextualMenu(
  navigation: { setOptions?: (options: Partial<NativeStackNavigationOptions>) => void },
  items: ContextualMenuItem[],
) {
  const latest = useRef(items);
  latest.current = items;

  const signature = items
    .map((item) => [item.key, item.label, item.icon, item.destructive ? 1 : 0, item.disabled ? 1 : 0, item.testID ?? ''].join('|'))
    .join('\n');

  useLayoutEffect(() => {
    // Screen tests render screens with a bare mock `navigation`; there's no header to update there.
    if (typeof navigation.setOptions !== 'function') {
      return;
    }
    const stable = latest.current.map((item) => ({
      ...item,
      onPress: () => latest.current.find((current) => current.key === item.key)?.onPress(),
    }));
    const options: ContextualMenuScreenOptions = { contextualMenu: stable.length > 0 ? stable : undefined };
    navigation.setOptions(options as Partial<NativeStackNavigationOptions>);
    // `signature` captures every field of `items` the header renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, signature]);
}

/** iOS reports a closed Modal via `onDismiss`; this is the fallback if that never fires (e.g. under Jest). */
const IOS_DISMISS_FALLBACK_MS = 450;

/** Where the header trigger sits on screen, so the sheet's X can sit exactly on top of it. */
interface TriggerFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The header's ☰ button and the bottom sheet it opens. Rendered by
 * `AppHeader` for any screen that registered actions via
 * `useContextualMenu` — screens never render it directly.
 *
 * Follows the app's existing bottom-sheet pattern (`InvoiceLimitModal`,
 * `DateField`): a transparent RN `Modal`, a dimmed backdrop that closes on
 * tap and blocks the screen behind it, and a surface sheet with rounded top
 * corners — plus a slide-up/fade animation. While open, the ☰ turns into an
 * X (drawn above the backdrop, over the header icon) that closes it; the
 * Android back button closes it too. The sheet slides up from the very
 * bottom of the screen (bottom: 0) by its own height, and pads in the
 * device's bottom safe area.
 *
 * Selecting an action closes the sheet first and runs the action once the
 * sheet is gone (so a Delete confirmation `Alert` or a navigation isn't
 * swallowed by the closing modal). Further taps are ignored until then, so an
 * action can't run twice.
 */
export function ContextualMenu({ items, testID = 'header-actions-menu' }: { items: ContextualMenuItem[]; testID?: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();

  const triggerRef = useRef<View>(null);
  const [frame, setFrame] = useState<TriggerFrame | null>(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [sheetHeight, setSheetHeight] = useState(windowHeight);
  const progress = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  const pendingAction = useRef<(() => unknown) | null>(null);
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);

  useEffect(
    () => () => {
      alive.current = false;
      if (fallbackTimer.current) {
        clearTimeout(fallbackTimer.current);
      }
    },
    [],
  );

  const runPendingAction = () => {
    if (fallbackTimer.current) {
      clearTimeout(fallbackTimer.current);
      fallbackTimer.current = null;
    }
    const action = pendingAction.current;
    pendingAction.current = null;
    if (action && alive.current) {
      action();
    }
  };

  const show = () => {
    if (open || mounted) {
      return;
    }
    closing.current = false;
    triggerRef.current?.measureInWindow?.((x, y, width, height) => {
      if (width > 0 && height > 0) {
        setFrame({ x, y, width, height });
      }
    });
    setOpen(true);
    setMounted(true);
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: SHEET_OPEN_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  const hide = (action?: () => unknown) => {
    if (closing.current) {
      return;
    }
    closing.current = true;
    pendingAction.current = action ?? null;
    setOpen(false);
    Animated.timing(progress, {
      toValue: 0,
      duration: SHEET_CLOSE_MS,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      if (!alive.current) {
        return;
      }
      setMounted(false);
      if (Platform.OS === 'ios') {
        // Wait for the modal to finish dismissing (`onDismiss`) before showing an Alert or navigating.
        fallbackTimer.current = setTimeout(runPendingAction, IOS_DISMISS_FALLBACK_MS);
      } else {
        runPendingAction();
      }
    });
  };

  const select = (item: ContextualMenuItem) => {
    if (item.disabled || closing.current) {
      return;
    }
    hide(item.onPress);
  };

  const firstDestructive = items.findIndex((item) => item.destructive);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [sheetHeight, 0] });

  // Header geometry fallback (16px bar padding, 40px button, rightmost slot pulled 8px into the padding) — see `AppHeader`.
  const closeFrame = frame ?? { x: -1, y: insets.top + 16, width: 40, height: 40 };

  return (
    <>
      <Pressable
        ref={triggerRef}
        onPress={() => (open ? hide() : show())}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={open ? 'Close actions menu' : 'More actions'}
        accessibilityState={{ expanded: open }}
        testID={`${testID}-trigger`}
        style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}
      >
        <Feather name={open ? 'x' : 'menu'} size={20} color={colors.text} />
      </Pressable>

      <Modal
        visible={mounted}
        transparent
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => hide()}
        onDismiss={Platform.OS === 'ios' ? runPendingAction : undefined}
        testID={`${testID}-modal`}
      >
        <View style={styles.root} accessibilityViewIsModal>
          <Animated.View style={[styles.backdrop, { opacity: progress }]}>
            <Pressable
              style={styles.fill}
              onPress={() => hide()}
              accessibilityLabel="Close actions menu"
              testID={`${testID}-backdrop`}
            />
          </Animated.View>

          {/* The header's ☰, turned into an X, sitting above the backdrop exactly where the header icon is. */}
          <Animated.View
            style={[
              styles.closeWrap,
              closeFrame.x >= 0 ? { left: closeFrame.x } : { right: 8 },
              { top: closeFrame.y, width: closeFrame.width, height: closeFrame.height, opacity: progress },
            ]}
          >
            <Pressable
              onPress={() => hide()}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close actions menu"
              testID={`${testID}-close`}
              style={({ pressed }) => [styles.closeButton, pressed && styles.triggerPressed]}
            >
              <Feather name="x" size={20} color={colors.text} />
            </Pressable>
          </Animated.View>

          <Animated.View
            // Anchored at the very bottom of the screen; the device's bottom safe area is padding inside the sheet.
            style={[styles.sheet, { paddingBottom: insets.bottom }, reduceMotion ? { opacity: progress } : { transform: [{ translateY }] }]}
            onLayout={(event) => setSheetHeight(event.nativeEvent.layout.height)}
            testID={`${testID}-sheet`}
          >
            <View style={styles.handle} />
            <ScrollView bounces={false} contentContainerStyle={styles.list}>
              {items.map((item, index) => (
                <React.Fragment key={item.key}>
                  {index === firstDestructive && index > 0 && <View style={styles.separator} />}
                  <Pressable
                    onPress={() => select(item)}
                    disabled={item.disabled}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    accessibilityState={{ disabled: !!item.disabled }}
                    testID={item.testID}
                    style={({ pressed }) => [
                      styles.item,
                      pressed && styles.itemPressed,
                      item.disabled && styles.itemDisabled,
                    ]}
                  >
                    <Feather name={item.icon} size={20} color={item.destructive ? colors.danger : colors.textMuted} />
                    <Text style={[styles.itemLabel, item.destructive && styles.itemLabelDestructive]}>{item.label}</Text>
                  </Pressable>
                </React.Fragment>
              ))}
            </ScrollView>
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  trigger: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  triggerPressed: { backgroundColor: colors.background },
  root: { flex: 1, justifyContent: 'flex-end' },
  fill: { flex: 1 },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  closeWrap: { position: 'absolute' },
  closeButton: {
    flex: 1,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  sheet: {
    maxHeight: '70%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: spacing.sm,
  },
  list: { paddingHorizontal: spacing.sm, paddingBottom: spacing.md },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: Math.max(MIN_TOUCH_TARGET, 52),
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  itemPressed: { backgroundColor: colors.background },
  itemDisabled: { opacity: 0.45 },
  itemLabel: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text },
  itemLabelDestructive: { color: colors.danger },
  separator: { height: 1, backgroundColor: colors.border, marginVertical: spacing.xs, marginHorizontal: spacing.md },
}));

import { Feather } from '@expo/vector-icons';
import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ProfileMenuButton } from '@/components/account/ProfileMenuButton';
import { ContextualMenu, contextualMenuFromOptions } from '@/components/shared/ContextualMenu';
import { makeStyles, useTheme } from '@/theme/theme';

/**
 * Single header used across every screen in the stack (wired in via
 * `screenOptions.header` on `RootNavigator`) so title placement, the back
 * arrow, and any right-side action stay visually consistent everywhere —
 * screens opt into a right-side icon via `options.headerRight`, same as
 * react-navigation's built-in header. Screens with secondary actions (Edit,
 * Share, Delete, …) register them via `useContextualMenu`, which adds a ☰
 * icon to the right of the profile icon.
 */
export function AppHeader({ navigation, route, options, back }: NativeStackHeaderProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const title = options.title ?? route.name;
  const contextualMenu = contextualMenuFromOptions(options);

  return (
    <View style={[styles.wrapper, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <View style={styles.side}>
          {!!back && (
            <Pressable
              onPress={navigation.goBack}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              testID="header-back"
              style={({ pressed }) => [styles.iconButton, styles.backButton, pressed && styles.iconButtonPressed]}
            >
              <Feather name="chevron-left" size={24} color={colors.text} />
            </Pressable>
          )}
        </View>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <View style={[styles.side, styles.sideRight, styles.rightActions]}>
          {typeof options.headerRight === 'function'
            ? options.headerRight({ canGoBack: !!back, tintColor: colors.text })
            : null}
          {/* Account icon + dropdown, top-right on every screen. */}
          <ProfileMenuButton />
          {/* This screen's secondary actions (see `useContextualMenu`) — only on screens that registered some. */}
          {!!contextualMenu?.length && <ContextualMenu items={contextualMenu} />}
        </View>
      </View>
    </View>
  );
}

/** Compact round icon button for the header's right side (profile/business icon, overflow menu, …). */
export function HeaderIconButton({
  icon,
  onPress,
  label,
  testID,
}: {
  icon: keyof typeof Feather.glyphMap;
  onPress: () => void;
  label: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [styles.iconButton, pressed && styles.iconButtonPressed]}
    >
      <Feather name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  wrapper: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  bar: {
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  side: { alignItems: 'flex-start', justifyContent: 'center' },
  sideRight: { alignItems: 'flex-end' },
  rightActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: -8 },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Pulls the back button left so the chevron's visible stroke (inset 16px
  // inside the 40px button) lines up with the 16px screen content gutter.
  backButton: { marginLeft: -16 },
  iconButtonPressed:{ backgroundColor: colors.background },
}));

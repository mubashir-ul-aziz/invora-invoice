import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAccountStore } from '@/state/accountStore';
import { makeStyles, useTheme } from '@/theme/theme';

import { useAccountActions } from './useAccountActions';

/** Header bar height below the safe-area inset (16 padding + 40 button + 16 padding) — the menu opens just under it. */
const HEADER_BAR_HEIGHT = 72;

function initialOf(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name?.trim() || email?.trim() || '?').charAt(0);
  return source.toUpperCase();
}

/**
 * The profile/account icon at the top right of every screen's header, and
 * its dropdown. Signed out: "Sign In with Google". Signed in: the Google
 * account's name and email, and "Sign Out". Reads `accountStore` directly, so
 * it updates the moment the account changes. A compact surface-card
 * dropdown (hairline borders, 15/500 labels); a screen's own secondary
 * actions use the ☰ `ContextualMenu` beside it instead.
 */
export function ProfileMenuButton() {
  const { colors } = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  // Loaded once at startup by `App.tsx`, before the first screen renders.
  const { signedIn, readOnly, profile, busy } = useAccountStore();
  const { signIn, signOut } = useAccountActions();

  const run = (action: () => unknown) => {
    setOpen(false);
    action();
  };

  const label = signedIn ? `Account: ${profile?.email ?? profile?.name ?? 'signed in'}` : 'Account: not signed in';

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="header-profile-button"
        style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : signedIn ? (
          <View style={styles.avatarSmall} testID="header-profile-avatar">
            <Text style={styles.avatarSmallText}>{initialOf(profile?.name, profile?.email)}</Text>
          </View>
        ) : (
          <Feather name="user" size={20} color={colors.text} />
        )}
        {readOnly && !busy && <View style={styles.badge} testID="header-profile-readonly-badge" />}
      </Pressable>

      <Modal visible={open} transparent statusBarTranslucent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} testID="profile-menu-backdrop">
          {/* Swallow taps on the card itself so they don't close the menu. */}
          <Pressable style={[styles.menu, { marginTop: insets.top + HEADER_BAR_HEIGHT - 8 }]} onPress={() => undefined} testID="profile-menu">
            {signedIn ? (
              <View style={styles.identity}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initialOf(profile?.name, profile?.email)}</Text>
                </View>
                <View style={styles.identityText}>
                  {!!profile?.name && (
                    <Text style={styles.name} numberOfLines={1} testID="profile-menu-name">
                      {profile.name}
                    </Text>
                  )}
                  {!!profile?.email && (
                    <Text style={styles.email} numberOfLines={1} testID="profile-menu-email">
                      {profile.email}
                    </Text>
                  )}
                  <Text style={styles.caption}>Signed in with Google</Text>
                </View>
              </View>
            ) : (
              <View style={styles.identity}>
                <View style={[styles.avatar, styles.avatarGuest]}>
                  <Feather name="user" size={18} color={colors.textMuted} />
                </View>
                <View style={styles.identityText}>
                  <Text style={styles.name}>Not signed in</Text>
                  <Text style={styles.caption} testID="profile-menu-status">
                    {readOnly ? 'Your data is read-only. Sign in to make changes.' : 'Using Metriqo as a guest'}
                  </Text>
                </View>
              </View>
            )}

            {signedIn ? (
              <Pressable
                onPress={() => run(signOut)}
                disabled={!!busy}
                accessibilityRole="button"
                accessibilityLabel="Sign Out"
                testID="profile-menu-sign-out"
                style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
              >
                <Feather name="log-out" size={16} color={colors.danger} />
                <Text style={[styles.menuItemLabel, styles.destructive]}>Sign Out</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => run(signIn)}
                disabled={!!busy}
                accessibilityRole="button"
                accessibilityLabel="Sign In with Google"
                testID="profile-menu-sign-in"
                style={({ pressed }) => [styles.menuItem, pressed && styles.menuItemPressed]}
              >
                <Feather name="log-in" size={16} color={colors.primary} />
                <Text style={[styles.menuItemLabel, styles.primaryLabel]}>Sign In with Google</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  trigger: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  triggerPressed: { backgroundColor: colors.background },
  avatarSmall: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmallText: { color: colors.primaryText, fontSize: 13, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.warning,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },

  backdrop: { flex: 1, alignItems: 'flex-end' },
  menu: {
    marginRight: 12,
    width: 270,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 6,
  },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16 },
  identityText: { flexShrink: 1, minWidth: 0 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarGuest: { backgroundColor: colors.background },
  avatarText: { color: colors.primaryText, fontSize: 16, fontWeight: '700' },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  email: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  caption: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  menuItemPressed: { backgroundColor: colors.background },
  menuItemLabel: { fontSize: 15, fontWeight: '500', color: colors.text },
  primaryLabel: { color: colors.primary },
  destructive: { color: colors.danger },
}));

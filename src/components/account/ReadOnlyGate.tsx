import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { useAccountStore } from '@/state/accountStore';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

import { useAccountActions } from './useAccountActions';

/**
 * Shown in place of an editor screen (new/edit invoice, customer, item,
 * payment, business profile, invoice settings…) while business data is
 * read-only after Sign Out. Same card language as `EmptyStateCard`. Signing
 * in from here swaps the real screen back in immediately.
 */
export function ReadOnlyNotice() {
  const { colors } = useTheme();
  const styles = useStyles();
  const navigation = useNavigation();
  const busy = useAccountStore((state) => state.busy);
  const { signIn } = useAccountActions();

  return (
    <View style={styles.centered} testID="read-only-notice">
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Feather name="lock" size={22} color={colors.locked} />
        </View>
        <Text style={styles.title}>Read-only while signed out</Text>
        <Text style={styles.message}>
          Your invoices, customers, items and business profile are safe on this device and can still be viewed. Sign in
          with Google to create or change anything.
        </Text>
        <View style={styles.actions}>
          <ActionButton
            label={busy === 'signing_in' ? 'Signing in…' : 'Sign In with Google'}
            icon="log-in"
            variant="primary"
            onPress={signIn}
            disabled={!!busy}
            testID="read-only-sign-in"
          />
          {navigation.canGoBack() && (
            <ActionButton label="Go back" onPress={() => navigation.goBack()} testID="read-only-go-back" />
          )}
        </View>
      </View>
    </View>
  );
}

/**
 * Wraps a screen that creates or edits business records. While read-only it
 * renders `ReadOnlyNotice` instead, whichever way the user got there (a
 * button, a deep link, a screen already open when they signed out). The
 * stores enforce the same rule underneath (`assertBusinessWritable`).
 */
export function withReadOnlyGate<P extends object>(Screen: React.ComponentType<P>): React.ComponentType<P> {
  function ReadOnlyGated(props: P) {
    const readOnly = useAccountStore((state) => state.readOnly);
    return readOnly ? <ReadOnlyNotice /> : <Screen {...props} />;
  }
  ReadOnlyGated.displayName = `withReadOnlyGate(${Screen.displayName ?? Screen.name ?? 'Screen'})`;
  return ReadOnlyGated;
}

const useStyles = makeStyles((colors) => ({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16, backgroundColor: colors.background },
  card: {
    ...surfaces.card(colors),
    width: '100%',
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.lockedBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: { fontSize: 16, fontWeight: '700', color: colors.text, textAlign: 'center' },
  message: { fontSize: 13, color: colors.textMuted, textAlign: 'center', maxWidth: 290 },
  actions: { alignSelf: 'stretch', marginTop: 10, gap: 8 },
}));

import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { FieldToggleRow } from '@/components/invoiceType/FieldToggleRow';
import { AppLockDialog } from '@/components/security/AppLockDialog';
import { EMPTY_SECURITY_SETTINGS_INPUT } from '@/domain/security/types';
import type { RootStackParamList } from '@/navigation/types';
import { useSecurityStore } from '@/state/securityStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Security'>;


/**
 * Security (Phase 10) — App Lock and Biometric Unlock. Each toggle saves
 * immediately (no separate "Save" button), the natural convention for a
 * settings switch. Reuses `FieldToggleRow` (Phase 3) instead of adding a new
 * `Switch`-based component, per the same "no unnecessary packages" reasoning
 * `OptionPicker`/`FieldToggleRow` already established.
 *
 * App Lock is the exception: turning it on opens `AppLockDialog` to choose
 * the Metriqo PIN or the phone's own security, and it only saves once that
 * has worked (M-11).
 *
 * `AppLockGate` (the runtime enforcement of these settings) reads this same
 * `securityStore` singleton — see its doc comment.
 *
 * Restyled to match the Stitch "Security" design's status-banner + grouped
 * cards. The banner's "Protected" state is now computed from the real
 * `appLockEnabled`/`biometricUnlockEnabled` values instead of Stitch's
 * fabricated "Verified 12m ago on iPhone 15 Pro" (no device/session/
 * verification-timestamp data exists anywhere in this app, so that claim
 * is dropped rather than shown). The App Lock and Biometric Unlock rows
 * stay real, wired to `securityStore`/`expo-local-authentication` exactly
 * as before. The footer's "256-bit hardware-backed... Secure Enclave"
 * encryption claim is dropped entirely for the same reason.
 */
export function SecurityScreen(_props: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { status, settings, lockMethod, biometricSupported, error, load, save, refreshDeviceSecurity, disableLock } =
    useSecurityStore();
  const [dialog, setDialog] = useState<'turn-on' | 'turn-off' | null>(null);

  useEffect(() => {
    load();
  }, [load]);

  if (status === 'loading' || status === 'idle') {
    return (
      <View style={styles.centered} testID="security-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'error') {
    return (
      <View style={styles.centered} testID="security-error">
        <Text style={styles.errorText}>Couldn't load your security settings.</Text>
        <Text style={styles.errorDetail}>{error}</Text>
        <ActionButton label="Try again" onPress={load} />
      </View>
    );
  }

  const current = settings ?? { ...EMPTY_SECURITY_SETTINGS_INPUT };
  const protectedState = current.appLockEnabled;

  const persist = async (next: typeof current) => {
    try {
      await save(next);
      toast.success('Security settings saved');
    } catch {
      toast.error({ title: "Couldn't save", message: 'Your security settings could not be saved. Please try again.' });
    }
  };

  const onToggleAppLock = async () => {
    if (!current.appLockEnabled) {
      // The phone's screen lock may have changed since this screen opened.
      await refreshDeviceSecurity();
      setDialog('turn-on');
    } else if (lockMethod === 'pin') {
      setDialog('turn-off');
    } else {
      try {
        await disableLock();
        toast.success('App Lock is off');
      } catch {
        toast.error({ title: "Couldn't save", message: 'App Lock could not be turned off. Please try again.' });
      }
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="security-screen">
      {/* Real status banner — computed from actual App Lock / Biometric state */}
      <View style={styles.banner} testID="security-status-banner">
        <View style={[styles.bannerIcon, !protectedState && styles.bannerIconOff]}>
          <Feather name="shield" size={20} color={protectedState ? colors.onTintGreen : colors.textMuted} />
        </View>
        <View style={styles.flexShrink}>
          <View style={styles.bannerBadgeRow}>
            <View style={[styles.bannerBadge, !protectedState && styles.bannerBadgeOff]}>
              <Text style={[styles.bannerBadgeText, !protectedState && styles.bannerBadgeTextOff]}>
                {protectedState ? 'Protected' : 'Not protected'}
              </Text>
            </View>
          </View>
          <Text style={styles.bannerCaption}>
            {protectedState
              ? lockMethod === 'pin'
                ? 'App Lock is on with your Metriqo PIN'
                : 'App Lock is on with your phone security'
              : 'Turn on App Lock below to protect this app'}
          </Text>
        </View>
      </View>

      <Section title="Access Control">
        <FieldToggleRow
          icon="lock"
          label="App Lock"
          description="Require authentication to open Metriqo"
          checked={current.appLockEnabled}
          onToggle={onToggleAppLock}
          testID="toggle-app-lock"
        />
        <FieldToggleRow
          icon="smartphone"
          label="Biometric Unlock (Face ID)"
          description="Ask for it as soon as Metriqo opens"
          checked={current.biometricUnlockEnabled && lockMethod === 'device'}
          disabled={!biometricSupported || lockMethod !== 'device'}
          disabledHint={biometricSupported ? 'Only with App Lock using phone security' : 'Not supported on this device'}
          onToggle={() =>
            persist({ ...current, biometricUnlockEnabled: !current.biometricUnlockEnabled })
          }
          testID="toggle-biometric-unlock"
        />
      </Section>

      {!!dialog && <AppLockDialog mode={dialog} onClose={() => setDialog(null)} />}

      {status === 'saving' && <ActivityIndicator color={colors.primary} testID="security-saving" />}
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <Text style={styles.sectionHeader}>{title}</Text>
      <View style={styles.sectionCard}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { color: colors.danger, fontWeight: '600' },
  errorDetail: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  flexShrink: { flexShrink: 1, minWidth: 0 },

  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  bannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.tintGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerIconOff: { backgroundColor: colors.background },
  bannerBadgeRow: { flexDirection: 'row' },
  bannerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.tintGreen,
  },
  bannerBadgeOff: { backgroundColor: colors.background },
  bannerBadgeText: { fontSize: 11, fontWeight: '700', color: colors.onTintGreen },
  bannerBadgeTextOff: { color: colors.textMuted },
  bannerCaption: { fontSize: 12, color: colors.textMuted, marginTop: 5 },

  section: { gap: 8 },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    paddingHorizontal: 2,
  },
  sectionCard: {
    gap: 4,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
}));

import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, AppState, type AppStateStatus, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { useAppLockStore } from '@/state/appLockStore';
import { useSecurityStore } from '@/state/securityStore';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  children: React.ReactNode;
}

/**
 * App Lock (Phase 10 — Settings). Wraps the whole app (see `App.tsx`): when
 * App Lock is off (the default — nothing here changes for an existing
 * install), `children` render immediately, same as before this phase. When
 * it's on, this gate shows a full-screen lock prompt instead of `children`
 * until the user authenticates — on first launch, and again every time the
 * app returns to the foreground after being backgrounded.
 *
 * Reads settings through the shared `securityStore` singleton (the same one
 * the Security screen's toggles write to) rather than its own repository
 * read, so a setting change is picked up without this component needing to
 * know about `SecurityRepository` directly — see `appLockStore`'s doc
 * comment for why the runtime lock/unlock state itself lives in a separate,
 * repository-free store.
 */
export function AppLockGate({ children }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { status, applyInitialState, lockIfEnabled, unlock } = useAppLockStore();
  const {
    status: securityStatus,
    settings,
    biometricSupported,
    error: securityError,
    load: loadSecuritySettings,
  } = useSecurityStore();

  const appState = useRef<AppStateStatus>(AppState.currentState);
  const autoUnlockAttempted = useRef(false);

  useEffect(() => {
    loadSecuritySettings();
  }, [loadSecuritySettings]);

  useEffect(() => {
    if (securityStatus === 'ready') {
      applyInitialState(settings?.appLockEnabled ?? false);
    }
  }, [securityStatus, settings, applyInitialState]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (/inactive|background/.test(appState.current) && nextState === 'active') {
        lockIfEnabled(settings?.appLockEnabled ?? false);
      }
      appState.current = nextState;
    });
    return () => subscription.remove();
  }, [lockIfEnabled, settings]);

  // Auto-attempt biometric authentication the moment the lock screen
  // appears, but only when the user opted into it — otherwise a manual
  // "Unlock" tap is what triggers the OS prompt (see the screen below).
  useEffect(() => {
    if (
      status === 'locked' &&
      !autoUnlockAttempted.current &&
      settings?.biometricUnlockEnabled &&
      biometricSupported
    ) {
      autoUnlockAttempted.current = true;
      unlock();
    }
    if (status === 'unlocked') {
      autoUnlockAttempted.current = false;
    }
  }, [status, settings, biometricSupported, unlock]);

  // Log why the settings couldn't be read — the store keeps the message but nothing else surfaces it.
  useEffect(() => {
    if (status === 'checking' && securityStatus === 'error' && securityError) {
      console.error('[AppLockGate] Could not load security settings:', securityError);
    }
  }, [status, securityStatus, securityError]);

  // The lock setting couldn't be read, so `applyInitialState` never runs. Without this the
  // spinner below would spin forever. Stays closed (no way past it but a successful read),
  // so a read failure can never skip App Lock.
  if (status === 'checking' && securityStatus === 'error') {
    return (
      <View style={styles.centered} testID="app-lock-load-error">
        <Text style={styles.title}>Couldn't load your settings</Text>
        <Text style={styles.subtitle}>
          Metriqo couldn't read its saved settings. If the app is open in another browser tab, close that tab, then try again.
        </Text>
        <ActionButton
          label="Try again"
          variant="primary"
          onPress={() => loadSecuritySettings()}
          testID="app-lock-retry"
        />
      </View>
    );
  }

  if (status === 'checking') {
    return (
      <View style={styles.centered} testID="app-lock-checking">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'locked') {
    const canUseBiometric = !!settings?.biometricUnlockEnabled && biometricSupported;
    return (
      <View style={styles.centered} testID="app-lock-screen">
        <Text style={styles.title}>Metriqo is locked</Text>
        <Text style={styles.subtitle}>
          {canUseBiometric
            ? 'Use Face ID / fingerprint, or your device passcode, to continue.'
            : 'Enter your device passcode to continue.'}
        </Text>
        <ActionButton label="Unlock" variant="primary" onPress={() => unlock()} testID="app-lock-unlock" />
      </View>
    );
  }

  return <>{children}</>;
}

const useStyles = makeStyles((colors) => ({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: colors.background,
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
}));

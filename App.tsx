import { DarkTheme, DefaultTheme, NavigationContainer, type Theme as NavigationTheme } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AutoBackupRunner } from '@/components/backup/AutoBackupRunner';
import { OnboardingGate } from '@/components/onboarding/OnboardingGate';
import { SubscriptionRunner } from '@/components/subscription/SubscriptionRunner';
import { AppLockGate } from '@/components/security/AppLockGate';
import { ToastHost } from '@/components/shared/ToastHost';
import { useImmediateAppUpdate } from '@/components/update/useImmediateAppUpdate';
import { getDatabase } from '@/data/db/client';
import { RootNavigator } from '@/navigation/RootNavigator';
import { useAccountStore } from '@/state/accountStore';
import { CurrencyProvider } from '@/state/currencyContext';
import { useThemeStore } from '@/state/themeStore';
import { APP_START_FADE_MS } from '@/theme/motion';
import { makeStyles, useTheme } from '@/theme/theme';

export default function App() {
  const styles = useStyles();
  const { scheme, colors } = useTheme();
  const [dbState, setDbState] = useState<'loading' | 'ready' | 'error'>('loading');
  const opacity = useRef(new Animated.Value(0)).current;
  // Runs before the database opens, so even a build that can't start can still be updated from Play.
  useImmediateAppUpdate();
  const navigationTheme = useMemo<NavigationTheme>(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.danger,
      },
    };
  }, [scheme, colors]);

  useEffect(() => {
    getDatabase()
      // Load the saved Light/Dark/System choice before the first screen draws, so it never flashes the wrong theme.
      .then(() => useThemeStore.getState().load())
      // Who is signed in (and so whether business data is read-only) is known before any screen can edit anything.
      .then(() => useAccountStore.getState().init())
      .then(() => setDbState('ready'))
      .catch(() => setDbState('error'));
  }, []);

  // Fade the first real screen in instead of popping it over the splash.
  useEffect(() => {
    if (dbState === 'loading') return;
    Animated.timing(opacity, {
      toValue: 1,
      duration: APP_START_FADE_MS,
      easing: Easing.inOut(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [dbState, opacity]);

  // The database usually opens in a few frames, so a plain background avoids a spinner flash.
  if (dbState === 'loading') {
    return <View style={styles.centered} />;
  }

  if (dbState === 'error') {
    return (
      <Animated.View style={[styles.centered, { opacity }]}>
        <Text style={styles.errorText}>Couldn't open the local database.</Text>
      </Animated.View>
    );
  }

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.root, { opacity }]}>
        <SafeAreaProvider>
          <KeyboardProvider>
            <NavigationContainer theme={navigationTheme}>
              <AppLockGate>
                <AutoBackupRunner>
                  <SubscriptionRunner>
                    <CurrencyProvider>
                      <OnboardingGate>
                        <RootNavigator />
                      </OnboardingGate>
                    </CurrencyProvider>
                  </SubscriptionRunner>
                </AutoBackupRunner>
                {/* After the navigator so it draws above every screen; inside the lock gate so nothing shows over the lock screen. */}
                <ToastHost />
              </AppLockGate>
            </NavigationContainer>
          </KeyboardProvider>
          {/* Follows the in-app choice, not just the device setting. */}
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        </SafeAreaProvider>
      </Animated.View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  root: { flex: 1, backgroundColor: colors.background },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  errorText: { color: colors.danger, textAlign: 'center', paddingHorizontal: 24 },
}));

import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOnboardingStore } from '@/state/onboardingStore';
import { colors } from '@/theme/colors';

import { OnboardingTour } from './OnboardingTour';

/**
 * Shows the welcome tour instead of the app on a brand-new install only.
 * Existing installs (with saved data) are marked done by the repository, so
 * an app update never interrupts them.
 */
export function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { status, load, complete } = useOnboardingStore();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    load();
  }, [load]);

  if (status === 'checking') {
    return <View style={styles.fill} testID="onboarding-checking" />;
  }

  if (status === 'pending') {
    return (
      <View style={[styles.fill, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <OnboardingTour onDone={complete} />
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.background },
});

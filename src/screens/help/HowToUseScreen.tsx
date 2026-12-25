import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { OnboardingTour } from '@/components/onboarding/OnboardingTour';
import { FIRST_INVOICE_STEPS } from '@/domain/onboarding/content';
import type { RootStackParamList } from '@/navigation/types';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'HowToUse'>;

/**
 * "How to Use Metriqo" — the first-invoice guide (add customer → add items →
 * save → share PDF), reachable any time from Settings, plus a way to replay
 * the welcome tour. Read-only: it never starts or changes an invoice.
 */
export function HowToUseScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [showTour, setShowTour] = useState(false);

  const openExamples = () => navigation.navigate('ExampleInvoices');

  if (showTour) {
    return (
      <OnboardingTour
        onDone={() => setShowTour(false)}
        onSeeExamples={() => {
          setShowTour(false);
          openExamples();
        }}
      />
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="how-to-use-screen">
      <Text style={styles.intro}>Make your first invoice in 4 simple steps.</Text>

      {FIRST_INVOICE_STEPS.map((step, index) => (
        <View key={step.key} style={styles.card} testID={`how-to-use-step-${step.key}`}>
          <View style={styles.stepHeader}>
            <View style={styles.number}>
              <Text style={styles.numberText}>{index + 1}</Text>
            </View>
            <Feather name={step.icon} size={24} color={colors.primary} />
            <Text style={styles.stepTitle} accessibilityRole="header">
              {step.title}
            </Text>
          </View>
          <Text style={styles.stepBody}>{step.body}</Text>
        </View>
      ))}

      <View style={styles.actions}>
        <ActionButton
          label="See example invoices"
          icon="file-text"
          size="large"
          onPress={openExamples}
          testID="how-to-use-examples"
        />
        <ActionButton
          label="Show the welcome tour"
          icon="play-circle"
          size="large"
          onPress={() => setShowTour(true)}
          testID="how-to-use-replay-tour"
        />
        <ActionButton
          label="Done"
          variant="primary"
          size="large"
          onPress={() => navigation.goBack()}
          testID="how-to-use-done"
        />
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  intro: { fontSize: 20, lineHeight: 28, fontWeight: '600', color: colors.text },
  card: {
    ...surfaces.card(colors),
    padding: 18,
    gap: 10,
  },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  number: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: { color: colors.primaryText, fontSize: 18, fontWeight: '800' },
  stepTitle: { flex: 1, fontSize: 20, lineHeight: 26, fontWeight: '700', color: colors.text },
  stepBody: { fontSize: 18, lineHeight: 27, color: colors.textMuted },
  actions: { gap: 12, marginTop: 8 },
}));

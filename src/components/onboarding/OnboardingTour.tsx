import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { ONBOARDING_SLIDES } from '@/domain/onboarding/content';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  /** Called on "Skip" and on "Get Started". */
  onDone: () => void;
  /** Adds "See example invoices" to the last screen. */
  onSeeExamples?: () => void;
}

/**
 * The three welcome screens, one at a time — no swiping or animation, just
 * large text and a single big button, so it's easy to follow at any age.
 * Used for the first launch (`OnboardingGate`) and from "How to Use Metriqo".
 */
export function OnboardingTour({ onDone, onSeeExamples }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [index, setIndex] = useState(0);
  const slide = ONBOARDING_SLIDES[index];
  const isLast = index === ONBOARDING_SLIDES.length - 1;

  return (
    <View style={styles.screen} testID="onboarding-tour">
      <View style={styles.topBar}>
        <Text style={styles.progress} testID="onboarding-progress">
          {index + 1} of {ONBOARDING_SLIDES.length}
        </Text>
        {!isLast && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip"
            hitSlop={12}
            onPress={onDone}
            testID="onboarding-skip"
            style={({ pressed }) => [styles.skip, pressed && styles.pressed]}
          >
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.iconCircle}>
          <Feather name={slide.icon} size={56} color={colors.primary} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {slide.title}
        </Text>
        <Text style={styles.text}>{slide.body}</Text>
        <View style={styles.dots} importantForAccessibility="no-hide-descendants">
          {ONBOARDING_SLIDES.map((s, i) => (
            <View key={s.key} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton
          label={isLast ? 'Get Started' : 'Next'}
          variant="primary"
          size="large"
          onPress={isLast ? onDone : () => setIndex(index + 1)}
          testID={isLast ? 'onboarding-get-started' : 'onboarding-next'}
        />
        {isLast && onSeeExamples && (
          <ActionButton label="See example invoices" size="large" onPress={onSeeExamples} testID="onboarding-see-examples" />
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 16,
    minHeight: 56,
  },
  progress: { fontSize: 16, fontWeight: '600', color: colors.textMuted },
  skip: { paddingVertical: 8, paddingHorizontal: 12 },
  skipText: { fontSize: 18, fontWeight: '700', color: colors.primary },
  pressed: { opacity: 0.7 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 20 },
  iconCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  title: { fontSize: 28, lineHeight: 36, fontWeight: '800', color: colors.text, textAlign: 'center' },
  text: { fontSize: 20, lineHeight: 30, color: colors.textMuted, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 10, marginTop: 8 },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.border },
  dotActive: { backgroundColor: colors.primary },
  footer: { paddingHorizontal: 24, paddingBottom: 24, paddingTop: 8, gap: 10 },
}));

import { Feather } from '@expo/vector-icons';
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import type { StorePackage } from '@/data/subscription/RevenueCatAdapter';
import { describeYearlyMonthlyEquivalent } from '@/domain/subscription/formatting';
import {
  FALLBACK_PRICES_USD,
  describePlanFeatures,
  formatFallbackPrice,
  type BillingPeriod,
  type PlanConfig,
} from '@/domain/subscription/plans';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  config: PlanConfig;
  period: BillingPeriod;
  /** The RevenueCat package for this plan + period; undefined until offerings load (or if it isn't configured). */
  pkg?: StorePackage;
  /** Savings line for the yearly toggle, only ever supplied when computed from real store prices. */
  savingsLabel?: string | null;
  isCurrent: boolean;
  /** The action for a plan you're not on. Ignored when `isCurrent` — that card shows a read-only "Current plan". */
  cta: { label: string; disabled: boolean; onPress: () => void } | null;
  /** Small explanatory line under the CTA (e.g. "Starts at your next renewal"). */
  ctaNote?: string | null;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * One plan on the Pricing screen. Purely presentational: every rule it shows
 * (limits, history access, badge) comes from `PlanConfig`. The price is the
 * RevenueCat package's localized `priceString` once the Offering has loaded;
 * until then (loading, offline, store unreachable) it is the plan's
 * configured standard price (`FALLBACK_PRICES_USD`), so plans never lose
 * their price. Display only — a purchase always needs the store package.
 */
export function PlanCard({ config, period, pkg, savingsLabel, isCurrent, cta, ctaNote, style, testID }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const isFree = config.id === 'free';
  const suffix = period === 'monthly' ? '/ month' : '/ year';

  let price: string;
  let subline: string | null = null;
  if (config.id === 'free') {
    price = 'Free';
  } else if (pkg) {
    price = pkg.priceString;
    subline = period === 'yearly' ? describeYearlyMonthlyEquivalent(pkg) : null;
  } else {
    price = formatFallbackPrice(config.id, period);
    subline =
      period === 'yearly'
        ? describeYearlyMonthlyEquivalent({
            plan: config.id,
            period,
            priceMicros: FALLBACK_PRICES_USD[config.id].yearly * 1_000_000,
            currencyCode: 'USD',
          })
        : null;
  }

  return (
    <View style={[styles.card, isCurrent && styles.cardCurrent, !!config.badge && styles.cardBadged, style]} testID={testID}>
      <View style={styles.headerRow}>
        <View style={styles.flexShrink}>
          <Text style={styles.name}>{config.label}</Text>
          <Text style={styles.tagline}>{config.tagline}</Text>
        </View>
        <View style={styles.pills}>
          {!!config.badge && (
            <View style={styles.badge} testID={`${testID}-badge`}>
              <Text style={styles.badgeText}>{config.badge}</Text>
            </View>
          )}
          {isCurrent && (
            <View style={styles.currentPill} testID={`${testID}-current`}>
              <Text style={styles.currentText}>CURRENT PLAN</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.priceRow}>
        <Text style={styles.price} testID={testID ? `${testID}-price` : undefined}>
          {price}
        </Text>
        {!isFree && <Text style={styles.suffix}>{suffix}</Text>}
      </View>
      {!!subline && <Text style={styles.subline}>{subline}</Text>}
      {period === 'yearly' && !!savingsLabel && !isFree && <Text style={styles.savings}>{savingsLabel}</Text>}

      <View style={styles.features}>
        {describePlanFeatures(config).map((feature) => (
          <View key={feature} style={styles.featureRow}>
            <Feather name="check" size={14} color={colors.primary} />
            <Text style={styles.featureText}>{feature}</Text>
          </View>
        ))}
      </View>

      {/* Pinned to the bottom so CTAs line up when the card is stretched to a shared row height. */}
      <View style={styles.footer}>
        {isCurrent ? (
          // Read-only: the plan you're on has nothing to buy, so the button says so and ignores taps.
          <View
            accessibilityRole="button"
            accessibilityLabel="Current plan"
            accessibilityState={{ disabled: true }}
            style={styles.cta}
            testID={testID ? `${testID}-cta` : undefined}
          >
            <Text style={styles.ctaCurrentText}>Current plan</Text>
          </View>
        ) : (
          cta && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={cta.label}
              accessibilityState={{ disabled: cta.disabled }}
              disabled={cta.disabled}
              onPress={cta.onPress}
              style={({ pressed }) => [styles.cta, cta.disabled && styles.ctaDisabled, pressed && styles.ctaPressed]}
              testID={testID ? `${testID}-cta` : undefined}
            >
              <Text style={styles.ctaText}>{cta.label}</Text>
            </PressableScale>
          )
        )}
        {!!ctaNote && <Text style={styles.ctaNote}>{ctaNote}</Text>}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    ...surfaces.card(colors),
    padding: 16,
    gap: 10,
  },
  cardCurrent: { borderColor: colors.primary },
  cardBadged: { borderColor: colors.primary, borderWidth: 2 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  flexShrink: { flexShrink: 1, minWidth: 0 },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  tagline: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  pills: { alignItems: 'flex-end', gap: 4 },
  badge: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 10, fontWeight: '800', color: colors.primaryText, letterSpacing: 0.5 },
  currentPill: { backgroundColor: colors.primarySurface, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  currentText: { fontSize: 10, fontWeight: '800', color: colors.primary, letterSpacing: 0.5 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  price: { fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  suffix: { fontSize: 13, color: colors.textMuted },
  subline: { fontSize: 12, color: colors.textMuted },
  savings: { fontSize: 12, fontWeight: '700', color: colors.primary },
  features: { gap: 6, marginVertical: 2 },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  featureText: { fontSize: 13, color: colors.text, flexShrink: 1 },
  footer: { marginTop: 'auto', gap: 10 },
  cta: {
    minHeight: 40,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  ctaDisabled: { opacity: 0.5 },
  ctaPressed: { opacity: 0.75 },
  ctaText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  ctaCurrentText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  ctaNote: { fontSize: 11, color: colors.textMuted, textAlign: 'center' },
}));

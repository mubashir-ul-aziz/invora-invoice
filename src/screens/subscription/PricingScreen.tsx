import { Feather } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SlidingHighlight } from '@/components/shared/SlidingHighlight';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { PlanCard } from '@/components/subscription/PlanCard';
import { confirmRestore } from '@/components/subscription/confirmRestore';
import { UsageMeter } from '@/components/subscription/UsageMeter';
import { SettingsRow } from '@/components/business/SettingsRow';
import {
  describeRenewal,
  describeStatus,
  formatDate,
  describeYearlySavings,
  formatSyncAge,
} from '@/domain/subscription/formatting';
import { decideInvoiceCreation } from '@/domain/subscription/invoiceAccess';
import { planChangeKind } from '@/domain/subscription/planChange';
import {
  BILLING_PERIODS,
  FALLBACK_PRICES_USD,
  PLAN_CONFIG,
  PLAN_ORDER,
  describePlanFeatures,
  isPaidPlan,
  type BillingPeriod,
  type PaidPlanId,
} from '@/domain/subscription/plans';
import { describeInvoiceLimitReached } from '@/domain/subscription/upgradeReason';
import type { OfferingsIssue } from '@/state/subscriptionStore';
import { useSubscription } from '@/state/useSubscription';
import { toast } from '@/state/toastStore';
import { radius, spacing, typography } from '@/theme/colors';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, makeThemed, useTheme } from '@/theme/theme';

import { customerCenterOutcomeMessage, paywallOutcomeMessage, purchaseOutcomeMessage, restoreOutcomeMessage } from './outcomeMessages';

const PERIOD_LABELS: Record<BillingPeriod, string> = { monthly: 'Monthly', yearly: 'Yearly' };

/** The configured standard price as a priced package, for savings arithmetic while store prices aren't loaded. */
function fallbackPriced(plan: PaidPlanId, period: BillingPeriod) {
  return { plan, period, priceMicros: FALLBACK_PRICES_USD[plan][period] * 1_000_000, currencyCode: 'USD' };
}

/**
 * What the plans notice says for each reason the store packages couldn't be
 * loaded. Plans, limits, features and standard prices stay visible in every
 * case; only purchasing waits for the store.
 */
const OFFERINGS_NOTICE: Record<OfferingsIssue, { title: string; message: string; retry: boolean }> = {
  offline: {
    title: "You're offline",
    message: 'Showing standard prices. Connect to the internet to upgrade.',
    retry: true,
  },
  unavailable: {
    title: "Purchases aren't available in this build",
    message: 'Showing standard prices. Plans can be viewed, but not purchased, in this version of the app.',
    retry: false,
  },
  configuration: {
    title: "Store plans couldn't be loaded",
    message: 'Showing standard prices. Upgrading will be possible once the store returns the plans.',
    retry: true,
  },
  unknown: {
    title: "Couldn't reach the store",
    message: 'Showing standard prices. Try again to load store prices and upgrade.',
    retry: true,
  },
};

const useToneColors = makeThemed((colors) => ({
  neutral: { background: colors.lockedBg, text: colors.textMuted },
  good: { background: colors.successBg, text: colors.success },
  warning: { background: colors.warningBg, text: colors.warning },
  bad: { background: colors.dangerBg, text: colors.danger },
}));

/**
 * Pricing / Subscription — Kinetic Ledger. One screen combining the Stitch
 * "Subscription Management" / "Current Subscription" hero (status, renewal,
 * usage, plan features, Manage/Change Plan/Restore actions) with the Stitch
 * "Pricing Plans" grid below it (billing toggle, all five plan cards). Folded
 * into one route rather than three — there is one subscription state, not
 * three (see `subscriptionStore`), and "Change Plan" simply
 * scrolls this same screen to the plan grid instead of opening a duplicate.
 *
 * Everything shown is derived, not hard-coded: plan rules and features from
 * `PLAN_CONFIG`/`describePlanFeatures`, prices from the RevenueCat
 * `metriqo_premium` Offering when it has loaded and the configured standard
 * prices (`FALLBACK_PRICES_USD`) otherwise — plans never lose their price.
 * When the store can't be reached, a notice explains why (offline / not
 * available in this build / store setup) and Upgrade explains itself on tap
 * instead of being silently disabled; a purchase is never faked — it always
 * goes through the real store package. Status/usage from `useSubscription()`.
 * Yearly savings come from the two store prices (or the two standard prices).
 * "Manage Subscription" appears only for a subscription Google Play manages.
 * Stitch's claims with no backing in this app (multi-business profiles,
 * payment QR codes, a "cloud backup vault", "bank-grade encryption", a
 * fabricated billing-issue countdown) are intentionally not shown.
 */
export function PricingScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const TONE_COLORS = useToneColors();
  const sub = useSubscription();
  const { width: windowWidth } = useWindowDimensions();
  const { refresh, loadOfferings, refreshUsage } = sub;
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  const [busyPlan, setBusyPlan] = useState<PaidPlanId | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const plansSectionY = useRef(0);

  useEffect(() => {
    refresh('screen');
    loadOfferings();
    refreshUsage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const findPackage = (plan: PaidPlanId, p: BillingPeriod) => sub.packages.find((pkg) => pkg.plan === plan && pkg.period === p);
  const offeringsReady = sub.offeringsStatus === 'ready';
  const notice = OFFERINGS_NOTICE[sub.offeringsIssue ?? 'unknown'];
  const savingsFor = (plan: PaidPlanId) => {
    const monthly = findPackage(plan, 'monthly');
    const yearly = findPackage(plan, 'yearly');
    return monthly || yearly
      ? describeYearlySavings(monthly, yearly)
      : describeYearlySavings(fallbackPriced(plan, 'monthly'), fallbackPriced(plan, 'yearly'));
  };
  const statusInfo = describeStatus(sub.status);
  const currentPlan = sub.currentPlan;
  const tone = TONE_COLORS[statusInfo.tone];
  const renewal = describeRenewal(sub.subscription, sub.status);
  const working = sub.status === 'LOADING' || sub.status === 'RESTORING' || sub.purchasing;
  const currentFeatures = describePlanFeatures(sub.planConfig);

  const handleManageSubscription = async () => {
    const opened = await sub.openManageSubscription();
    if (!opened && !sub.managementUrl) {
      toast.info({ title: 'Nothing to manage in Google Play', message: 'There is no active Google Play subscription for this app.' });
    }
  };

  const handlePurchase = async (plan: PaidPlanId) => {
    setBusyPlan(plan);
    try {
      const outcome = await sub.purchase(plan, period);
      const message = purchaseOutcomeMessage(outcome, PLAN_CONFIG[plan].label);
      if (message) {
        toast.show(message.type, message);
      }
    } finally {
      setBusyPlan(null);
    }
  };

  /**
   * Paid → Free is a cancellation, never a purchase: open Google Play's
   * management page for this subscription (or RevenueCat's Customer Center
   * when Google Play doesn't manage it). Nothing changes in Metriqo until
   * RevenueCat reports the cancellation and, later, the expiry.
   */
  const handleSwitchToFree = () => {
    const endsAt = sub.subscription.expiresAt;
    const until = endsAt !== null ? ` until ${formatDate(endsAt)}` : ' until the end of your billing period';
    Alert.alert(
      'Switch to Free',
      `To move to Free, cancel your ${sub.planConfig.label} subscription. You keep ${sub.planConfig.label}${until}, then Metriqo switches to Free automatically. Your invoices and customers stay saved.`,
      [
        { text: 'Not now', style: 'cancel' },
        sub.managementUrl
          ? { text: 'Cancel in Google Play', onPress: handleManageSubscription }
          : { text: 'Manage subscription', onPress: handlePresentCustomerCenter },
      ],
    );
  };

  const handleRestore = () =>
    confirmRestore(sub.restoreMayMoveSubscription, async () => {
      const message = restoreOutcomeMessage(await sub.restore());
      toast.show(message.type, message);
    });

  const handlePresentPaywall = async () => {
    const outcome = await sub.presentPaywall();
    const message = paywallOutcomeMessage(outcome);
    if (message) {
      toast.show(message.type, message);
    }
  };

  const handlePresentCustomerCenter = async () => {
    const outcome = await sub.presentCustomerCenter();
    const message = customerCenterOutcomeMessage(outcome);
    if (message) {
      toast.show(message.type, message);
    }
  };

  const scrollToPlans = () => {
    scrollRef.current?.scrollTo({ y: Math.max(0, plansSectionY.current - spacing.lg), animated: true });
  };

  // The same rule the save-time check uses, against the reading refreshed on mount — never how the user got here.
  const limitReached = !!sub.usage && !decideInvoiceCreation(sub.usage).allowed;
  const limitCopy = describeInvoiceLimitReached(sub.usage?.limit);
  // Leave the next card peeking in from the edge so the row reads as scrollable.
  const cardWidth = { width: Math.min(windowWidth * 0.78, 340) };

  return (
    <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={styles.content} testID="pricing-screen">
      <View style={limitReached && styles.reasonBanner}>
        {limitReached && (
          <View style={styles.reasonRow} testID="pricing-reason">
            <View style={styles.reasonIcon}>
              <Feather name="lock" size={16} color={colors.primary} />
            </View>
            <View style={styles.flexShrink}>
              <Text style={styles.reasonTitle}>{limitCopy.title}</Text>
              <Text style={styles.reasonMessage}>{limitCopy.message}</Text>
            </View>
          </View>
        )}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Upgrade now"
          testID="pricing-reason-upgrade"
          onPress={handlePresentPaywall}
          disabled={working}
          style={({ pressed }) => [styles.reasonUpgradeButton, pressed && styles.pressed]}
        >
          <Text style={styles.reasonUpgradeText}>{working ? 'Working…' : 'Upgrade now'}</Text>
        </PressableScale>
      </View>

      {/* trust === 'stale': the cache hasn't been verified for longer than the offline policy allows
          (`OFFLINE_GRACE_MS`, 3 days — see offlinePolicy.ts), so `sub.plan` has already fallen back to Free even
          though `sub.subscription.plan` (the last thing RevenueCat actually confirmed) was paid. The
          generic "Not verified yet" status pill doesn't convey that, so a paying user needs an explicit
          nudge to reconnect rather than assuming they've simply lost their plan. */}
      {sub.trust === 'stale' && isPaidPlan(sub.subscription.plan) && (
        <View style={styles.staleBanner} testID="pricing-stale-trust">
          <View style={styles.staleIcon}>
            <Feather name="alert-triangle" size={16} color={colors.warning} />
          </View>
          <View style={styles.flexShrink}>
            <Text style={styles.staleTitle}>Verify your subscription</Text>
            <Text style={styles.staleMessage}>
              We haven't been able to confirm your {PLAN_CONFIG[sub.subscription.plan].label} plan for more than 3 days, so
              Free limits apply for now. Connect to the internet to verify your subscription and restore full access.
            </Text>
          </View>
        </View>
      )}

      {/* Current subscription — status, renewal, usage, plan features (Stitch "Subscription Management" / "Current Subscription") */}
      <View style={styles.card} testID="pricing-current">
        <View style={styles.currentTop}>
          <View style={styles.flexShrink}>
            <Text style={styles.eyebrow}>CURRENT PLAN</Text>
            <View style={styles.currentPlanRow}>
              <Text style={styles.currentPlan} testID="pricing-current-plan">
                {currentPlan.name}
              </Text>
              {sub.isPaid && !!sub.subscription.billingPeriod && (
                <Text style={styles.currentPeriod} testID="pricing-current-period">
                  {sub.subscription.billingPeriod === 'yearly' ? 'Yearly' : 'Monthly'}
                </Text>
              )}
            </View>
          </View>
          <View style={[styles.statusPill, { backgroundColor: tone.background }]} testID="pricing-status">
            <Text style={[styles.statusText, { color: tone.text }]}>{statusInfo.label}</Text>
          </View>
        </View>
        {!!renewal && <Text style={styles.detail}>{renewal}</Text>}
        {sub.isOffline && (
          <View style={styles.offlineRow} testID="pricing-offline">
            <Feather name="wifi-off" size={13} color={colors.textMuted} />
            <Text style={styles.detail}>
              Offline — last verified {formatSyncAge(sub.subscription.lastSyncedAt, sub.currentTime())}. Metriqo keeps working
              on your saved plan.
            </Text>
          </View>
        )}

        <UsageMeter usage={sub.usage} testID="pricing-usage" />

        <View style={styles.divider} />

        <Text style={styles.featuresHeading}>Plan features</Text>
        <View style={styles.featureList} testID="pricing-current-features">
          {currentFeatures.map((feature) => (
            <View key={feature} style={styles.featureRow}>
              <Feather name="check" size={14} color={colors.primary} />
              <Text style={styles.featureText}>{feature}</Text>
            </View>
          ))}
        </View>

        {sub.isPaid && (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Change plan"
            testID="pricing-change-plan"
            onPress={scrollToPlans}
            style={({ pressed }) => [styles.changePlanButton, pressed && styles.pressed]}
          >
            <Text style={styles.changePlanText}>Change Plan</Text>
            <Feather name="chevron-down" size={16} color={colors.primary} />
          </PressableScale>
        )}
      </View>

      {/* Manage + Restore (Stitch "Subscription Management" actions). "Manage Subscription" opens Google Play
          ONLY for an active subscription Google Play manages — never the empty generic Play page for a Free
          user or a RevenueCat Test Store purchase. */}
      <View style={styles.actionsGroup}>
        {!!sub.managementUrl && (
          <SettingsRow
            icon="external-link"
            label="Manage Subscription"
            description="Renewal, cancellation and payment method in Google Play"
            onPress={handleManageSubscription}
            testID="action-manage-subscription"
          />
        )}
        {sub.isPaid && sub.activeStore === 'TEST_STORE' && (
          <View style={styles.testStoreNote} testID="pricing-test-store-note">
            <Feather name="info" size={14} color={colors.textMuted} />
            <Text style={styles.detail}>
              Test Store purchase — it isn't a Google Play subscription. Manage or expire it from the RevenueCat dashboard
              (Customers).
            </Text>
          </View>
        )}
        <SettingsRow
          icon="rotate-ccw"
          label="Restore Purchases"
          description="Check your store account for an active Metriqo subscription"
          onPress={handleRestore}
          testID="action-restore-purchases"
        />
        <SettingsRow
          icon="life-buoy"
          label="Customer Center"
          description="Manage, pause or cancel your subscription, or get help"
          onPress={handlePresentCustomerCenter}
          testID="action-customer-center"
        />
      </View>

      {/* Plan grid (Stitch "Pricing Plans") */}
      <View onLayout={(e) => (plansSectionY.current = e.nativeEvent.layout.y)}>
        <Text style={styles.sectionHeading}>All plans</Text>
      </View>

      <View style={styles.toggle} accessibilityRole="tablist">
        <SlidingHighlight index={BILLING_PERIODS.indexOf(period)} count={BILLING_PERIODS.length} inset={spacing.xs} gap={spacing.xs} style={styles.toggleHighlight} />
        {BILLING_PERIODS.map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              testID={`billing-toggle-${p}`}
              onPress={() => setPeriod(p)}
              style={styles.toggleOption}
            >
              <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{PERIOD_LABELS[p]}</Text>
            </Pressable>
          );
        })}
      </View>

      {sub.offeringsStatus === 'error' && (
        <View style={styles.errorCard} testID="pricing-offerings-error">
          <Feather name={sub.offeringsIssue === 'offline' ? 'wifi-off' : 'info'} size={16} color={colors.warning} />
          <View style={styles.flexShrink}>
            <Text style={styles.errorTitle}>{notice.title}</Text>
            <Text style={styles.detail}>{notice.message}</Text>
            {__DEV__ && !!sub.offeringsError && (
              <Text style={styles.devDetail} testID="pricing-offerings-dev-detail">
                [Development] {sub.offeringsError}
              </Text>
            )}
          </View>
          {notice.retry && (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Try again"
              testID="pricing-retry-offerings"
              onPress={() => loadOfferings(true)}
              style={({ pressed }) => [styles.retryButton, pressed && styles.pressed]}
            >
              <Text style={styles.retryText}>Retry</Text>
            </PressableScale>
          )}
        </View>
      )}

      {/* One row, horizontally scrollable. The row's default `alignItems: 'stretch'` sizes every card to the
          tallest one, and PlanCard pins its CTA to the bottom so the buttons line up. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.plansScroller}
        contentContainerStyle={styles.plansRow}
        testID="pricing-plans-row"
      >
        {PLAN_ORDER.map((planId) => {
          const config = PLAN_CONFIG[planId];
          if (planId === 'free') {
            // Free is not a store product: a paid user moves to Free by cancelling, and keeps the paid plan
            // until RevenueCat reports it expired. Already cancelled → just say when that happens.
            const paidEndsAt = sub.subscription.isActive ? sub.subscription.expiresAt : null;
            const cancelled = sub.isPaid && sub.subscription.isActive && !sub.subscription.willRenew;
            return (
              <PlanCard
                key={planId}
                testID="plan-free"
                style={cardWidth}
                config={config}
                period={period}
                isCurrent={sub.plan === 'free'}
                cta={{
                  label: 'Switch to Free',
                  disabled: working,
                  // Already cancelled → the switch is already on its way; say so rather than asking to cancel again.
                  onPress: cancelled
                    ? () =>
                        toast.info({
                          title: 'Already switching to Free',
                          message: `Your ${sub.planConfig.label} plan is cancelled. Metriqo moves to Free automatically when it ends.`,
                        })
                    : handleSwitchToFree,
                }}
                ctaNote={
                  !sub.isPaid
                    ? null
                    : cancelled
                      ? `Your ${sub.planConfig.label} plan ends${paidEndsAt !== null ? ` ${formatDate(paidEndsAt)}` : ' at the end of its billing period'}. Metriqo moves to Free automatically after that.`
                      : 'Cancel your subscription in Google Play. You keep your paid plan until the end of the billing period.'
                }
              />
            );
          }
          const paidPlan: PaidPlanId = planId;
          const pkg = findPackage(paidPlan, period);
          const currentPackage =
            isPaidPlan(sub.plan) && sub.subscription.billingPeriod
              ? findPackage(sub.plan, sub.subscription.billingPeriod)
              : undefined;
          const kind = planChangeKind(
            { plan: sub.plan, period: sub.subscription.billingPeriod },
            { plan: paidPlan, period },
            { current: currentPackage, target: pkg },
          );
          const isCurrent = kind === 'same';
          const label = kind === 'immediate' || kind === 'new' ? `Upgrade to ${config.label}` : `Switch to ${config.label}`;
          return (
            <PlanCard
              key={planId}
              testID={`plan-${planId}`}
              style={cardWidth}
              config={config}
              period={period}
              pkg={pkg}
              savingsLabel={savingsFor(paidPlan)}
              isCurrent={isCurrent}
              cta={{
                label: busyPlan === paidPlan ? 'Working…' : label,
                // Only blocked while something is already in progress. Offline / store problems are
                // explained on tap by the purchase outcome — never silently disabled, never faked.
                disabled: working,
                onPress: () => handlePurchase(paidPlan),
              }}
              ctaNote={
                kind === 'deferred'
                  ? 'Starts at your next renewal — you keep your current plan until then.'
                  : !isCurrent && offeringsReady && !pkg
                    ? 'Not available from the store right now'
                    : null
              }
            />
          );
        })}
      </ScrollView>

      <Text style={styles.fineprint}>
        Renewal, cancellation, plan changes and your payment method are managed in Google Play. Payments are processed by
        Google Play — Metriqo never sees your card details.
      </Text>

      <Text style={styles.fineprint} testID="pricing-data-note">
        Your invoices, customers and payments always stay saved on this device and open on every plan. A plan only controls how
        many new invoices you can create each month.
      </Text>
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl + spacing.lg },
  flexShrink: { flexShrink: 1, minWidth: 0 },
  pressed: { opacity: 0.75 },

  reasonBanner: {
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.lg,
  },
  reasonRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  reasonUpgradeButton: {
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reasonUpgradeText: { fontSize: typography.bodyBold.fontSize, fontWeight: '700', color: colors.primaryText },
  reasonIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.primarySurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reasonTitle: { fontSize: typography.h3.fontSize, fontWeight: typography.h3.weight, color: colors.text },
  reasonMessage: { fontSize: typography.caption.fontSize, color: colors.textMuted, marginTop: 2, lineHeight: 17 },

  staleBanner: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
    backgroundColor: colors.warningBg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.warning,
    padding: spacing.lg,
  },
  staleIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  staleTitle: { fontSize: typography.h3.fontSize, fontWeight: typography.h3.weight, color: colors.text },
  staleMessage: { fontSize: typography.caption.fontSize, color: colors.textMuted, marginTop: 2, lineHeight: 17 },

  card: { ...surfaces.card(colors), padding: spacing.lg, gap: spacing.md },
  currentTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  eyebrow: { fontSize: typography.label.fontSize, fontWeight: typography.label.weight, color: colors.textMuted, letterSpacing: 0.6 },
  currentPlanRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  currentPlan: { fontSize: typography.h1.fontSize, fontWeight: typography.h1.weight, color: colors.text },
  currentPeriod: { fontSize: typography.caption.fontSize, fontWeight: '600', color: colors.textMuted },
  statusPill: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, maxWidth: '55%' },
  statusText: { fontSize: typography.label.fontSize, fontWeight: '700' },
  detail: { fontSize: typography.caption.fontSize, color: colors.textMuted, lineHeight: 17, flexShrink: 1 },
  offlineRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  divider: { height: 1, backgroundColor: colors.border },
  featuresHeading: { fontSize: typography.label.fontSize, fontWeight: '800', color: colors.textMuted, letterSpacing: 0.4 },
  featureList: { gap: spacing.sm },
  featureRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  featureText: { fontSize: typography.body.fontSize, color: colors.text, flexShrink: 1 },
  changePlanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySurface,
  },
  changePlanText: { fontSize: typography.bodyBold.fontSize, fontWeight: '700', color: colors.primary },

  actionsGroup: { gap: spacing.sm },
  sectionHeading: { fontSize: typography.h2.fontSize, fontWeight: typography.h2.weight, color: colors.text, paddingTop: spacing.sm },

  toggle: {
    ...surfaces.flat(colors),
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    alignSelf: 'stretch',
  },
  toggleOption: { flex: 1, alignItems: 'center', paddingVertical: spacing.sm + 1, borderRadius: radius.sm + 1 },
  toggleHighlight: { backgroundColor: colors.primary, borderRadius: radius.sm + 1 },
  toggleText: { fontSize: typography.bodyBold.fontSize, fontWeight: '700', color: colors.textMuted },
  toggleTextActive: { color: colors.primaryText },

  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  errorTitle: { fontSize: typography.bodyBold.fontSize, fontWeight: '700', color: colors.text },
  devDetail: { fontSize: typography.caption.fontSize, color: colors.warning, marginTop: spacing.xs, lineHeight: 16 },
  retryButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, backgroundColor: colors.warningBg },
  retryText: { fontSize: typography.caption.fontSize, fontWeight: '700', color: colors.warning },
  testStoreNote: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', paddingHorizontal: spacing.sm },

  // Bleed past the screen padding so cards scroll edge to edge, but start aligned with the content.
  plansScroller: { marginHorizontal: -spacing.lg },
  plansRow: { gap: spacing.md, paddingHorizontal: spacing.lg },

  fineprint: { fontSize: typography.caption.fontSize, color: colors.textMuted, lineHeight: 16, textAlign: 'center' },
}));

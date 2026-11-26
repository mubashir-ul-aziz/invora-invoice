import { useCallback } from 'react';

import { guardBusinessWrite } from '@/components/account/guardBusinessWrite';
import { canUsePricingMethod } from '@/domain/subscription/customerAccess';
import { describeCurrentPlan } from '@/domain/subscription/formatting';
import { effectiveNow } from '@/domain/subscription/offlinePolicy';
import { getPlanConfig, isPaidPlan } from '@/domain/subscription/plans';

import { useSubscriptionStore } from './subscriptionStore';

/** The slice of a navigation prop the creation guard needs. */
interface PricingNavigation {
  navigate: (screen: 'Pricing') => void;
}

/**
 * The one hook screens use to ask "is the user allowed to…?" and to read the
 * subscription. Screens never look at a plan name — they call these
 * predicates, which are backed by `PLAN_CONFIG` and the pure rules in
 * `domain/subscription`.
 */
export function useSubscription() {
  const state = useSubscriptionStore();
  const { resolved, snapshot, usage } = state;
  const plan = snapshot.plan;

  const currentTime = () => effectiveNow(Date.now(), snapshot.clockHighWaterMs);

  // A usage reading from before the month rolled over no longer applies.
  const usageIsCurrent = !!usage && currentTime() < usage.resetsAt;
  const atInvoiceLimit = !!usage && usageIsCurrent && usage.limit !== null && usage.used >= usage.limit;

  /**
   * Early, synchronous feedback for the "new invoice" entry points: if the
   * last known usage is already at the limit, block instead of starting a
   * flow the user can't finish. This is UX only — the real limit is enforced
   * when the invoice is saved (`invoiceStore.create`).
   *
   * By default this navigates straight to Pricing (unchanged behavior). Pass
   * `onBlocked` to show the `InvoiceLimitModal` in place instead — the
   * caller decides how to present the block, the hook only decides whether
   * to block, from the same `atInvoiceLimit` every screen already reads.
   * Returns whether `proceed` ran.
   */
  const guardInvoiceCreation = useCallback(
    (navigation: PricingNavigation, proceed: () => void, onBlocked?: () => void): boolean => {
      // Read-only after Sign Out is a separate rule from the plan's invoice limit, checked first.
      if (!guardBusinessWrite()) {
        return false;
      }
      if (atInvoiceLimit) {
        if (onBlocked) {
          onBlocked();
        } else {
          navigation.navigate('Pricing');
        }
        return false;
      }
      proceed();
      return true;
    },
    [atInvoiceLimit],
  );

  return {
    /** False until the cached subscription has been read once at startup. */
    resolved,
    plan,
    planConfig: getPlanConfig(plan),
    /** What to call the plan on screen. Never "Free" while it is still being checked. */
    currentPlan: describeCurrentPlan(snapshot),
    syncState: snapshot.syncState,
    /** True when Restore could move a subscription here from another account, so the UI must confirm first. */
    restoreMayMoveSubscription: !snapshot.subscription.isActive,
    isPaid: isPaidPlan(plan),
    status: state.displayStatus,
    subscription: snapshot.subscription,
    trust: snapshot.trust,
    isOffline: snapshot.isOffline,
    usage,
    atInvoiceLimit,
    packages: state.packages,
    offeringsStatus: state.offeringsStatus,
    offeringsError: state.offeringsError,
    offeringsIssue: state.offeringsIssue,
    /** Google Play management link for an active Play subscription; null = nothing in Play to manage. */
    managementUrl: snapshot.managementUrl,
    /** RevenueCat store of the active entitlement (`PLAY_STORE`, `TEST_STORE`, …); null when none/unverified. */
    activeStore: snapshot.activeStore,
    purchasing: state.purchasing,
    purchasePending: state.purchasePending,
    verifying: state.verifying,
    verification: snapshot.verification,
    presentingCustomerCenter: state.presentingCustomerCenter,

    // --- decisions -------------------------------------------------------
    canCreateInvoice: state.checkCanCreateInvoice,
    guardInvoiceCreation,
    canUsePricingMethod: (pricingMethodId: string) => canUsePricingMethod(plan, pricingMethodId),
    currentTime,

    // --- actions ---------------------------------------------------------
    refresh: state.refresh,
    refreshUsage: state.refreshUsage,
    loadOfferings: state.loadOfferings,
    purchase: state.purchase,
    restore: state.restore,
    verifyPlan: state.verifyPlan,
    openManageSubscription: state.openManageSubscription,
    presentPaywall: state.presentPaywall,
    presentCustomerCenter: state.presentCustomerCenter,
  };
}

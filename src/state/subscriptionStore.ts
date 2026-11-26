import { create } from 'zustand';

import { getEntitlementService, getIdentityService, getSubscriptionService } from '@/data/container';
import type { PurchaseAccountGate } from '@/data/account/AccountService';
import type { IdentityService } from '@/data/identity/IdentityService';
import type { EntitlementService } from '@/data/subscription/EntitlementService';
import { RevenueCatError, type StorePackage } from '@/data/subscription/RevenueCatAdapter';
import type {
  CustomerCenterOutcome,
  PaywallOutcome,
  PurchaseOutcome,
  RestoreOutcome,
  SubscriptionService,
  SyncTrigger,
  VerifyOutcome,
} from '@/data/subscription/SubscriptionService';
import { openWebsite } from '@/lib/linking';
import type { InvoiceCreationDecision, InvoiceUsage } from '@/domain/subscription/invoiceAccess';
import type { BillingPeriod, PaidPlanId } from '@/domain/subscription/plans';
import { deriveDisplayStatus, type SubscriptionBusyState } from '@/domain/subscription/status';
import { INITIAL_SNAPSHOT, type SubscriptionSnapshot, type SubscriptionStatus } from '@/domain/subscription/types';

import { useAccountStore } from './accountStore';

/** The real sign-in gate: Google Sign-In first when signed out, then RevenueCat on the account's own App User ID. */
const accountPurchaseGate = () => useAccountStore.getState().ensureReadyForPurchase();

/** Maps a gate that didn't clear to the purchase/paywall outcome reported instead. Nothing was started. */
function blockedByGate(gate: Exclude<PurchaseAccountGate, { status: 'ready' }>) {
  switch (gate.status) {
    case 'sign_in_cancelled':
      return { status: 'sign_in_cancelled' } as const;
    case 'sign_in_failed':
    case 'identity_failed':
      return { status: 'sign_in_failed', message: gate.message } as const;
    case 'network_error':
      return { status: 'sign_in_failed', message: 'Connect to the internet to link your Google account to your subscription.' } as const;
  }
}

export type OfferingsStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Why the store packages couldn't be loaded — each gets its own message, and
 * none of them hides plans or prices (the screen falls back to the
 * configured prices):
 *  - `unavailable`: no usable RevenueCat SDK/key in this build;
 *  - `offline`: no connection (or RevenueCat unreachable);
 *  - `configuration`: RevenueCat answered but has no usable Offering/packages;
 *  - `unknown`: anything else.
 */
export type OfferingsIssue = 'unavailable' | 'offline' | 'configuration' | 'unknown';

function offeringsIssueOf(error: unknown): OfferingsIssue {
  if (error instanceof RevenueCatError) {
    switch (error.kind) {
      case 'not_configured':
        return 'unavailable';
      case 'network':
      case 'store_unavailable':
        return 'offline';
      case 'configuration':
      case 'product_unavailable':
        return 'configuration';
      default:
        return 'unknown';
    }
  }
  return 'unknown';
}

interface SubscriptionState {
  /** `false` until the cached subscription has been read once at startup; until then the plan is a placeholder. */
  resolved: boolean;
  snapshot: SubscriptionSnapshot;
  /** What the UI shows: the snapshot's status with transient overlays (loading/restoring/pending). */
  displayStatus: SubscriptionStatus;
  busy: SubscriptionBusyState;
  purchasing: boolean;
  /** A purchase was started but the store hasn't confirmed it; nothing is unlocked until it does. */
  purchasePending: boolean;
  /** RevenueCat's Customer Center is currently on screen. */
  presentingCustomerCenter: boolean;
  packages: StorePackage[];
  offeringsStatus: OfferingsStatus;
  offeringsError: string | null;
  offeringsIssue: OfferingsIssue | null;
  /** Last known invoice usage; null until first loaded. */
  usage: InvoiceUsage | null;
  /** A "Refresh Plan" verification is in flight. */
  verifying: boolean;

  /** Reads the cache, starts background listeners, then syncs with RevenueCat. Safe to call once at startup. */
  init: () => Promise<void>;
  /** Refreshes from RevenueCat (startup, foreground, connectivity, opening the pricing screen). Never throws. */
  refresh: (trigger?: SyncTrigger) => Promise<void>;
  refreshUsage: () => Promise<void>;
  /** "Refresh Plan": requests fresh CustomerInfo from RevenueCat and says whether the plan was actually verified. Never throws. */
  verifyPlan: () => Promise<VerifyOutcome>;
  /**
   * After a backup restore: the plan is re-read from RevenueCat (never from
   * the backup) and the invoice-usage meter recomputed against the restored
   * invoices. Offline, the current verified state simply stays in force.
   */
  refreshAfterRestore: () => Promise<void>;
  /** A fresh, authoritative "may the user create another invoice?" answer (also updates `usage`). */
  checkCanCreateInvoice: () => Promise<InvoiceCreationDecision>;
  loadOfferings: (force?: boolean) => Promise<void>;
  purchase: (plan: PaidPlanId, period: BillingPeriod) => Promise<PurchaseOutcome>;
  restore: () => Promise<RestoreOutcome>;
  /**
   * Opens Google Play's management page for the active Play subscription.
   * Resolves false (and opens nothing) when there is no Google-Play-managed
   * subscription — never the empty generic Play "Subscriptions" page.
   */
  openManageSubscription: () => Promise<boolean>;
  /** Presents RevenueCat's hosted Paywall UI (the dashboard's multi-tier `metriqo_premium` Offering paywall). */
  presentPaywall: () => Promise<PaywallOutcome>;
  /** Presents RevenueCat's hosted Customer Center (manage/cancel/get help). */
  presentCustomerCenter: () => Promise<CustomerCenterOutcome>;
}

function displayStatusOf(
  snapshot: SubscriptionSnapshot,
  busy: SubscriptionBusyState,
  purchasePending: boolean,
): SubscriptionStatus {
  return deriveDisplayStatus({
    subscription: snapshot.subscription,
    plan: snapshot.plan,
    trust: snapshot.trust,
    isOffline: snapshot.isOffline,
    busy,
    purchasePending,
    syncState: snapshot.syncState,
  });
}

/**
 * The UI-facing subscription store. Thin by design: state + actions that
 * delegate to `SubscriptionService` (RevenueCat/cache) and `EntitlementService`
 * (decisions). Dependencies resolve lazily so tests can inject fakes via
 * `createSubscriptionStore` and importing this module never touches
 * RevenueCat or SQLite.
 */
export function createSubscriptionStore(
  getService: () => SubscriptionService = getSubscriptionService,
  getEntitlement: () => EntitlementService = getEntitlementService,
  openUrl: (url: string) => Promise<boolean> = openWebsite,
  getIdentity: () => IdentityService = getIdentityService,
  /**
   * Runs before every purchase and paywall: signs the user in with Google if
   * needed and puts RevenueCat on the account's App User ID. Anything but
   * `ready` means no purchase is started.
   */
  purchaseGate: () => Promise<PurchaseAccountGate> = accountPurchaseGate,
) {
  let initialized = false;

  return create<SubscriptionState>((set, get) => {
    const apply = (patch: Partial<SubscriptionState>) => {
      const next = { ...get(), ...patch };
      set({ ...patch, displayStatus: displayStatusOf(next.snapshot, next.busy, next.purchasePending) });
    };

    const onSnapshot = (snapshot: SubscriptionSnapshot) => {
      const planChanged = snapshot.plan !== get().snapshot.plan;
      // A pending purchase is settled the moment an active plan actually arrives.
      const purchasePending = get().purchasePending && !snapshot.subscription.isActive;
      apply({ snapshot, purchasePending, resolved: true });
      if (planChanged) {
        // The monthly limit belongs to the plan, so the usage meter must be recomputed for the new one.
        get().refreshUsage();
      }
    };

    /**
     * The sign-in gate, run only when RevenueCat is usable in this build:
     * without it no purchase or restore can start anyway, and the user gets
     * the "not available" explanation instead of a pointless sign-in prompt.
     */
    const gateIfPurchasable = async (): Promise<PurchaseAccountGate> =>
      getService().isRevenueCatAvailable() ? purchaseGate() : { status: 'ready' };

    return {
      resolved: false,
      snapshot: INITIAL_SNAPSHOT,
      displayStatus: 'LOADING',
      busy: null,
      purchasing: false,
      purchasePending: false,
      presentingCustomerCenter: false,
      packages: [],
      offeringsStatus: 'idle',
      offeringsError: null,
      offeringsIssue: null,
      usage: null,
      verifying: false,

      init: async () => {
        if (initialized) {
          return;
        }
        initialized = true;
        apply({ busy: 'loading' });
        try {
          const service = getService();
          service.subscribe(onSnapshot);
          service.startListening();
          getEntitlement().onUsageChanged(() => {
            get().refreshUsage();
          });
          await service.loadCached();
        } catch {
          // Couldn't even read the cache (storage error): run as Free rather than block the app.
          apply({ resolved: true, busy: null });
        }
        apply({ resolved: true, busy: null });
        // Creates the local identity row on first launch (no sign-in prompt).
        // A guest is never logged in to RevenueCat: the SDK keeps its own
        // App User ID (anonymous, or whatever Android restored from a
        // backup), so nothing here can move the app off a paying customer.
        // A signed-in Google account is (re-)identified with its stable,
        // `sub`-derived App User ID BEFORE the startup sync — a no-op when the
        // SDK is already on it — so the sync reads that account's plan.
        try {
          const identity = await getIdentity().getOrCreateLocalUserId();
          const appUserId = await getIdentity().getRevenueCatAppUserId(identity);
          if (appUserId) {
            await getService().identifyUser(appUserId);
          }
        } catch {
          // Storage unavailable: the subscription doesn't depend on it. An
          // offline identify is retried by the service when the connection returns.
        }
        // Sequential on purpose: usage is computed against the plan, so it must wait for the sync to settle.
        await get().refresh('startup');
        await get().refreshUsage();
      },

      refresh: async (trigger = 'screen') => {
        try {
          await getService().refresh(trigger);
        } catch {
          // The service already falls back to the cached state; nothing to surface here.
        }
      },

      refreshUsage: async () => {
        try {
          apply({ usage: await getEntitlement().getInvoiceUsage() });
        } catch {
          // Leave the last known usage in place; the hard limit check happens at creation time anyway.
        }
      },

      verifyPlan: async () => {
        apply({ verifying: true });
        try {
          const outcome = await getService().verifyNow();
          apply({ verifying: false });
          if (outcome.status === 'verified') {
            await get().refreshUsage();
          }
          return outcome;
        } catch {
          apply({ verifying: false });
          return { status: 'unreachable', snapshot: get().snapshot };
        }
      },

      refreshAfterRestore: async () => {
        await get().refresh('backup_restore');
        await get().refreshUsage();
      },

      checkCanCreateInvoice: async () => {
        const decision = await getEntitlement().canCreateInvoice();
        apply({ usage: decision.usage });
        return decision;
      },

      loadOfferings: async (force = false) => {
        apply({ offeringsStatus: 'loading', offeringsError: null, offeringsIssue: null });
        try {
          const packages = await getService().getOfferings(force);
          apply({ packages, offeringsStatus: 'ready' });
        } catch (error) {
          apply({
            offeringsStatus: 'error',
            offeringsIssue: offeringsIssueOf(error),
            offeringsError: error instanceof Error ? error.message : 'Plans could not be loaded.',
          });
        }
      },

      purchase: async (plan, period) => {
        apply({ purchasing: true, purchasePending: false });
        try {
          // Sign-in first, for every paid plan. The store purchase only starts once this clears.
          const gate = await gateIfPurchasable();
          if (gate.status !== 'ready') {
            apply({ purchasing: false });
            return blockedByGate(gate);
          }
          const outcome = await getService().purchase(plan, period);
          apply({ purchasing: false, purchasePending: outcome.status === 'pending' });
          if (outcome.status === 'success' || outcome.status === 'scheduled' || outcome.status === 'already_subscribed') {
            // The new plan's monthly limit applies right away (e.g. Free 8/8 → Starter 8/15).
            await get().refreshUsage();
          }
          if (outcome.status === 'product_unavailable' && get().offeringsStatus !== 'ready') {
            // Re-check the Offering so the screen shows why the package is missing.
            get().loadOfferings(true);
          }
          return outcome;
        } catch (error) {
          apply({ purchasing: false });
          return { status: 'failed', message: error instanceof Error ? error.message : 'The purchase could not be completed.' };
        }
      },

      restore: async () => {
        apply({ busy: 'restoring', purchasePending: false });
        try {
          // Restore also needs the Google account: with RevenueCat's "Transfer" restore behavior, restoring on an
          // anonymous ID would move the subscription OFF the user's Google account.
          const gate = await gateIfPurchasable();
          if (gate.status !== 'ready') {
            apply({ busy: null });
            return blockedByGate(gate);
          }
          const outcome = await getService().restore();
          apply({ busy: null });
          if (outcome.status === 'restored' || outcome.status === 'already_active' || outcome.status === 'nothing_to_restore') {
            await get().refreshUsage();
          }
          return outcome;
        } catch (error) {
          apply({ busy: null });
          return { status: 'failed', message: error instanceof Error ? error.message : 'Purchases could not be restored.' };
        }
      },

      openManageSubscription: async () => {
        const url = getService().getManagementUrl();
        return url ? openUrl(url) : false;
      },

      presentPaywall: async () => {
        apply({ purchasing: true, purchasePending: false });
        try {
          // Same sign-in gate as `purchase` — the paywall can sell every paid plan.
          const gate = await gateIfPurchasable();
          if (gate.status !== 'ready') {
            apply({ purchasing: false });
            return blockedByGate(gate);
          }
          const outcome = await getService().presentPaywall();
          apply({ purchasing: false });
          if (outcome.status === 'purchased' || outcome.status === 'restored') {
            await get().refreshUsage();
          }
          return outcome;
        } catch (error) {
          apply({ purchasing: false });
          return { status: 'failed', message: error instanceof Error ? error.message : 'The paywall could not be shown.' };
        }
      },

      presentCustomerCenter: async () => {
        apply({ presentingCustomerCenter: true });
        try {
          const outcome = await getService().presentCustomerCenter();
          apply({ presentingCustomerCenter: false });
          return outcome;
        } catch (error) {
          apply({ presentingCustomerCenter: false });
          return { status: 'failed', message: error instanceof Error ? error.message : 'Could not open support options.' };
        }
      },
    };
  });
}

/** App-wide singleton store, wired to the real RevenueCat/SQLite-backed services. */
export const useSubscriptionStore = createSubscriptionStore();

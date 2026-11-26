import {
  normalizeCustomerInfo,
  resolveActiveProduct,
  type ActiveProduct,
  type CustomerInfoLike,
} from '@/domain/subscription/entitlementMapping';
import { resolveEffectivePlan } from '@/domain/subscription/offlinePolicy';
import {
  planChangeKind,
  planChangeType,
  subscriptionIdOf,
  type CurrentPlanRef,
  type PlanChangeKind,
  type PlanChangeType,
} from '@/domain/subscription/planChange';
import {
  PLAN_CONFIG,
  REVENUECAT_ENTITLEMENT_ID,
  isPaidPlan,
  planRank,
  type BillingPeriod,
  type PaidPlanId,
} from '@/domain/subscription/plans';
import { deriveDisplayStatus } from '@/domain/subscription/status';
import {
  EMPTY_CACHE_RECORD,
  INITIAL_SNAPSHOT,
  type NormalizedSubscription,
  type PlanSyncState,
  type SubscriptionCacheRecord,
  type SubscriptionSnapshot,
} from '@/domain/subscription/types';

import type { ConnectivityService } from './ConnectivityService';
import {
  REPLACEMENT_MODE_FOR_TIMING,
  RevenueCatError,
  isAnonymousAppUserId,
  type ProductChange,
  type RevenueCatAdapter,
  type StorePackage,
} from './RevenueCatAdapter';
import type { SubscriptionCache } from './SubscriptionCache';
import type { RevenueCatStoreKind } from './revenueCatConfig';

/** The Android application id — must match `app.json` (`com.metriqo.invoice`). */
export const ANDROID_PACKAGE_NAME = 'com.metriqo.invoice';

/** Google's documented subscription-management page. */
export const DEFAULT_MANAGE_SUBSCRIPTIONS_URL = 'https://play.google.com/store/account/subscriptions';

/**
 * Where "Manage subscription" may send the user — ONLY for an active
 * `metriqo_premium` entitlement that Google Play manages: RevenueCat's own
 * `managementURL` when it's an https link, otherwise Google Play's deep link
 * to this exact subscription. Everything else (Free, expired, a RevenueCat
 * Test Store purchase, another store) returns null, so the app never opens an
 * empty generic Play "Subscriptions" page.
 */
export function playManagementUrlFor(info: CustomerInfoLike): string | null {
  const entitlement = info.entitlements.active[REVENUECAT_ENTITLEMENT_ID];
  if (!entitlement?.isActive || entitlement.store !== 'PLAY_STORE') {
    return null;
  }
  if (info.managementURL && /^https:\/\//i.test(info.managementURL)) {
    return info.managementURL;
  }
  const sku = entitlement.productIdentifier.split(':')[0];
  return `${DEFAULT_MANAGE_SUBSCRIPTIONS_URL}?sku=${encodeURIComponent(sku)}&package=${ANDROID_PACKAGE_NAME}`;
}

/** A RevenueCat answer whose server timestamp is within this of the device clock counts as fresh (i.e. not the SDK's offline cache). */
export const FRESH_TOLERANCE_MS = 15 * 60 * 1000;

/** True when RevenueCat reports `productId` as one of the user's active subscriptions under the active entitlement. */
export function ownsProduct(info: CustomerInfoLike, productId: string): boolean {
  const entitlement = info.entitlements.active[REVENUECAT_ENTITLEMENT_ID];
  if (!entitlement?.isActive) return false;
  return [entitlement.productIdentifier, ...(info.activeSubscriptions ?? [])].some(
    (id) => subscriptionIdOf(id) === subscriptionIdOf(productId),
  );
}

export interface PlanChangeDetails {
  store: RevenueCatStoreKind | null;
  info: CustomerInfoLike;
  owned: ActiveProduct | null;
  currentRef: CurrentPlanRef;
  target: { plan: PaidPlanId; period: BillingPeriod };
  targetProductId: string;
  targetPackageId: string;
  type: PlanChangeType;
  kind: PlanChangeKind;
  change: ProductChange | undefined;
}

const STORE_LABELS: Record<RevenueCatStoreKind, string> = {
  test_store: 'test_store (RevenueCat Test Store / simulated store)',
  google_play: 'google_play (Google Play Billing)',
};

/** The developer-facing "PLAN CHANGE" block logged before every purchase. Contains product ids only — no keys or payment data. */
export function describePlanChange(details: PlanChangeDetails): string {
  const { store, info, owned, currentRef, target, change } = details;
  const entitlement = info.entitlements.active[REVENUECAT_ENTITLEMENT_ID];
  let oldProduct = 'none (first purchase — nothing to replace)';
  if (change) {
    oldProduct = change.oldProductIdentifier;
  } else if (owned && store === 'test_store') {
    oldProduct = 'none (RevenueCat Test Store cannot replace subscriptions — plain purchase)';
  } else if (owned) {
    oldProduct = 'none';
  }
  return [
    '========== PLAN CHANGE ==========',
    `Store environment: ${store ? STORE_LABELS[store] : 'unavailable'}`,
    `Current plan: ${currentRef.plan}${currentRef.period ? ` (${currentRef.period})` : ''}`,
    `Current active product ID: ${owned?.productId ?? 'none'}`,
    `Current active entitlement: ${
      entitlement?.isActive ? `${REVENUECAT_ENTITLEMENT_ID} via ${entitlement.productIdentifier} (store ${entitlement.store ?? 'unknown'})` : 'none'
    }`,
    `Target plan: ${target.plan} (${target.period})`,
    `Target product ID: ${details.targetProductId}`,
    `Target package: ${details.targetPackageId}`,
    `Change type: ${details.type} (timing: ${details.kind})`,
    `oldProductId being passed: ${oldProduct}`,
    `replacementMode: ${change ? REPLACEMENT_MODE_FOR_TIMING[change.timing] : 'none'}`,
    `CustomerInfo active subscriptions: ${JSON.stringify(info.activeSubscriptions ?? [])}`,
    '=================================',
  ].join('\n');
}

/** Development-only diagnostics (same convention as the RevenueCat adapter's logs). */
function devLog(message: string): void {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log(`[Subscription]\n${message}`);
  }
}
/** Don't rewrite the clock high-water mark more often than this. */
const CLOCK_WRITE_INTERVAL_MS = 60 * 1000;

export type SyncTrigger =
  | 'startup'
  | 'foreground'
  | 'connectivity'
  | 'screen'
  | 'listener'
  | 'expiry'
  /** The user tapped "Refresh Plan" / "Verify now". */
  | 'manual'
  /** Right after a backup was restored — the plan must come from RevenueCat, never from the backup. */
  | 'backup_restore';

export type PurchaseOutcome =
  /** Google Play + RevenueCat confirmed an active entitlement for the chosen plan. */
  | { status: 'success'; snapshot: SubscriptionSnapshot }
  /** Google Play accepted a plan change that starts at the next renewal. Nothing was charged now. */
  | { status: 'scheduled'; snapshot: SubscriptionSnapshot }
  /**
   * RevenueCat Test Store only (development builds): the lower plan was
   * bought and RevenueCat confirmed it, but the Test Store can't replace the
   * user's existing higher test subscription, so that one stays the
   * effective plan until it ends.
   */
  | { status: 'test_store_overlap'; snapshot: SubscriptionSnapshot }
  /** The store hasn't confirmed the payment yet (e.g. a pending Play transaction). Nothing is unlocked. */
  | { status: 'pending' }
  | { status: 'cancelled' }
  /** RevenueCat confirms this account already has the plan. Only ever returned while the plan is actually active here. */
  | { status: 'already_subscribed'; snapshot: SubscriptionSnapshot }
  /**
   * Google Play says this Play account already owns the subscription, but
   * RevenueCat has it under a different App User ID (e.g. before a
   * reinstall). Nothing was charged; Restore Purchases can move it here.
   */
  | { status: 'owned_by_other_account'; snapshot: SubscriptionSnapshot }
  | { status: 'network_error' }
  | { status: 'store_unavailable' }
  | { status: 'product_unavailable' }
  /** RevenueCat isn't configured for this build (no public key / not Android or iOS / no native module). `reason` is developer-facing. */
  | { status: 'unavailable'; reason?: string | null }
  | { status: 'failed'; message: string }
  /** Purchases require a Google account: the user closed Google Sign-In. Nothing was started or charged. */
  | { status: 'sign_in_cancelled' }
  /** Google Sign-In (or linking it to RevenueCat) failed. Nothing was started or charged. */
  | { status: 'sign_in_failed'; message: string };

export type RestoreOutcome =
  | { status: 'restored'; snapshot: SubscriptionSnapshot }
  | { status: 'already_active'; snapshot: SubscriptionSnapshot }
  | { status: 'nothing_to_restore'; snapshot: SubscriptionSnapshot }
  /** The Play purchase belongs to another App User ID and RevenueCat's restore behavior won't move it. */
  | { status: 'receipt_in_use' }
  | { status: 'network_error' }
  | { status: 'store_unavailable' }
  | { status: 'unavailable'; reason?: string | null }
  | { status: 'failed'; message: string }
  /** Restore needs the Google account (see `subscriptionStore.restore`); sign-in didn't complete, nothing was restored or moved. */
  | { status: 'sign_in_cancelled' }
  | { status: 'sign_in_failed'; message: string };

export type PaywallOutcome =
  /** RevenueCat's paywall confirmed the entitlement itself — no separate confirmation check, unlike `purchase()`. */
  | { status: 'purchased'; snapshot: SubscriptionSnapshot }
  | { status: 'restored'; snapshot: SubscriptionSnapshot }
  | { status: 'cancelled' }
  /** The paywall had nothing to show (e.g. the user already has every entitlement it offers). */
  | { status: 'not_presented' }
  | { status: 'unavailable' }
  | { status: 'failed'; message: string }
  /** See `PurchaseOutcome` — the paywall wasn't shown because sign-in didn't complete. */
  | { status: 'sign_in_cancelled' }
  | { status: 'sign_in_failed'; message: string };

export type CustomerCenterOutcome =
  | { status: 'shown' }
  | { status: 'unavailable' }
  | { status: 'failed'; message: string };

/**
 * Result of an explicit "Refresh Plan". Anything but `verified` means the
 * plan could not be confirmed *right now* — it is pending, never a
 * confirmed expiry, and the last verified plan stays in force under the
 * offline policy.
 */
export type VerifyOutcome =
  | { status: 'verified'; snapshot: SubscriptionSnapshot }
  /** No internet connection. */
  | { status: 'offline'; snapshot: SubscriptionSnapshot }
  /** Online, but RevenueCat couldn't be reached or only the SDK's cached answer came back (e.g. the device clock is far off). */
  | { status: 'unreachable'; snapshot: SubscriptionSnapshot }
  | { status: 'unavailable'; reason?: string | null };

export type IdentifyOutcome =
  | { status: 'identified'; snapshot: SubscriptionSnapshot }
  /** The SDK is already on this App User ID — nothing to do. */
  | { status: 'already_identified'; snapshot: SubscriptionSnapshot }
  /** Offline or unreachable. The identify is retried when the connection returns. */
  | { status: 'network_error' }
  | { status: 'unavailable' }
  | { status: 'failed'; message: string };

export type ClearIdentityOutcome =
  /** RevenueCat is back on a fresh anonymous ID and the plan was re-read for it. */
  | { status: 'cleared'; snapshot: SubscriptionSnapshot }
  /** Signing out needs a connection, so a paid plan can't linger in the cache afterwards. Nothing changed. */
  | { status: 'network_error' }
  | { status: 'unavailable' }
  /** RevenueCat refused. Nothing changed. */
  | { status: 'failed'; message: string };

function toNormalized(record: SubscriptionCacheRecord): NormalizedSubscription {
  return {
    plan: record.plan,
    isActive: record.isActive,
    expiresAt: record.expiresAt,
    willRenew: record.willRenew,
    billingIssue: record.billingIssue,
    billingPeriod: record.billingPeriod,
    lastSyncedAt: record.lastSyncedAt,
    source: record.source,
  };
}

/**
 * Orchestrates RevenueCat (the subscription authority) and the on-device
 * cache (an offline fallback only). It holds the current
 * `SubscriptionSnapshot`, refreshes it from RevenueCat when it can, and falls
 * back to the cache under the documented offline policy when it can't. It
 * never invents a paid plan: a plan only ever comes from a RevenueCat
 * `CustomerInfo`, and "purchase succeeded" is reported only after RevenueCat
 * returns an active entitlement for the plan that was bought.
 *
 * It never touches card or payment data — Google Play handles the
 * transaction; this class only sees the resulting CustomerInfo.
 */
export class SubscriptionService {
  private snapshot: SubscriptionSnapshot = INITIAL_SNAPSHOT;
  private record: SubscriptionCacheRecord = EMPTY_CACHE_RECORD;
  private verified = false;
  private isOffline = false;
  private syncState: PlanSyncState = 'checking';
  /** The SDK's App User ID as last read from it, or set by a completed logIn/logOut. Null until known. */
  private appUserId: string | null = null;
  /** True while logIn/logOut runs: listener updates are dropped, they may belong to either identity. */
  private switchingIdentity = false;
  /** Bumped on every identity switch, so a listener update that started before one is discarded. */
  private identityEpoch = 0;
  /** An identify that failed for lack of a connection, retried when it returns. */
  private pendingIdentity: string | null = null;
  private managementUrl: string | null = null;
  private activeStore: string | null = null;
  private inflightRefresh: Promise<SubscriptionSnapshot> | null = null;
  private offerings: StorePackage[] | null = null;
  private listeners = new Set<(snapshot: SubscriptionSnapshot) => void>();

  constructor(
    private readonly adapter: RevenueCatAdapter,
    private readonly cache: SubscriptionCache,
    private readonly connectivity: ConnectivityService,
    private readonly now: () => number = Date.now,
    private readonly log: (message: string) => void = devLog,
  ) {}

  getSnapshot(): SubscriptionSnapshot {
    return this.snapshot;
  }

  /** Subscribes to snapshot changes. Returns an unsubscribe function. */
  subscribe(listener: (snapshot: SubscriptionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isRevenueCatAvailable(): boolean {
    return this.adapter.isAvailable();
  }

  /** `test_store` (development) / `google_play` (release) / null when RevenueCat isn't usable. */
  getStoreKind(): RevenueCatStoreKind | null {
    return this.adapter.getStoreKind();
  }

  /** Developer-facing reason RevenueCat isn't usable in this build; null when it is. */
  getUnavailableReason(): string | null {
    return this.adapter.getUnavailableReason();
  }

  /**
   * Where "Manage subscription" should open, or null when there is no
   * Google-Play-managed subscription to manage (see `playManagementUrlFor`).
   */
  getManagementUrl(): string | null {
    return this.snapshot.managementUrl;
  }

  private publish(record: SubscriptionCacheRecord): SubscriptionSnapshot {
    this.record = record;
    const subscription = toNormalized(record);
    const { plan, trust } = resolveEffectivePlan({
      subscription,
      now: this.now(),
      clockHighWaterMs: record.clockHighWaterMs,
      verifiedThisSession: this.verified,
    });
    this.snapshot = {
      plan,
      trust,
      status: deriveDisplayStatus({
        subscription,
        plan,
        trust,
        isOffline: this.isOffline,
        busy: null,
        purchasePending: false,
        syncState: this.syncState,
      }),
      subscription,
      isOffline: this.isOffline,
      syncState: this.syncState,
      clockHighWaterMs: record.clockHighWaterMs,
      managementUrl: this.managementUrl,
      activeStore: this.activeStore,
      verification: { lastVerifiedAt: record.lastVerifiedAt },
    };
    this.listeners.forEach((listener) => listener(this.snapshot));
    return this.snapshot;
  }

  /**
   * Cold start: publishes whatever the cache holds for the SDK's current
   * App User ID immediately, before any network call. `syncState` stays
   * `checking` until RevenueCat answers.
   */
  async loadCached(): Promise<SubscriptionSnapshot> {
    this.verified = false;
    this.syncState = 'checking';
    await this.readAppUserId();
    return this.publish(await this.readCacheForIdentity());
  }

  /** The SDK's App User ID, or null when it can't be read (RevenueCat unavailable). Local, no network. */
  async getAppUserId(): Promise<string | null> {
    return this.readAppUserId();
  }

  private async readAppUserId(): Promise<string | null> {
    if (!this.adapter.isAvailable()) {
      return this.appUserId;
    }
    try {
      this.appUserId = await this.adapter.getAppUserID();
    } catch {
      // Keep the last known ID.
    }
    return this.appUserId;
  }

  /**
   * The cache, but only if it was verified under the SDK's current App User
   * ID. A record from another identity keeps its anti-tamper counters and
   * usage, and loses its plan: it never grants anything to this one.
   */
  private async readCacheForIdentity(): Promise<SubscriptionCacheRecord> {
    const record = await this.cache.read();
    if (this.appUserId && record.revenueCatUserId && record.revenueCatUserId !== this.appUserId) {
      return {
        ...EMPTY_CACHE_RECORD,
        clockHighWaterMs: record.clockHighWaterMs,
        usage: record.usage,
        revenueCatUserId: record.revenueCatUserId,
      };
    }
    return record;
  }

  /**
   * "Refresh Plan": asks RevenueCat for a fresh CustomerInfo (bypassing the
   * SDK cache, same as every `refresh()`), and reports whether it actually
   * verified. Never opens Google Play and never waits on a fixed delay.
   */
  async verifyNow(): Promise<VerifyOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable', reason: this.adapter.getUnavailableReason() };
    }
    if (!(await this.connectivity.isOnline())) {
      this.verified = false;
      this.isOffline = true;
      this.syncState = 'offline';
      return { status: 'offline', snapshot: this.publish(await this.readCacheForIdentity()) };
    }
    const snapshot = await this.refresh('manual');
    return this.verified ? { status: 'verified', snapshot } : { status: 'unreachable', snapshot };
  }

  /**
   * Advances the "latest device time ever seen" mark so a rolled-back clock
   * gains nothing. Cheap: skips the write unless a minute has passed.
   */
  async touchClock(): Promise<SubscriptionCacheRecord> {
    const current = await this.cache.read();
    const now = this.now();
    if (now - current.clockHighWaterMs < CLOCK_WRITE_INTERVAL_MS) {
      return current;
    }
    return this.cache.update((cur) => ({ ...cur, clockHighWaterMs: Math.max(cur.clockHighWaterMs, now) }));
  }

  /**
   * Asks RevenueCat for the current CustomerInfo, maps it, updates the cache
   * and publishes. If RevenueCat can't be reached, publishes the cached state
   * under the offline policy instead of downgrading. Concurrent calls share
   * one in-flight request. Always bypasses the SDK's CustomerInfo cache:
   * every trigger here is a moment the plan may have changed (a renewal or
   * expiry while the app sat open, a purchase made elsewhere).
   */
  refresh(_trigger: SyncTrigger = 'screen'): Promise<SubscriptionSnapshot> {
    if (!this.inflightRefresh) {
      this.inflightRefresh = this.doRefresh().finally(() => {
        this.inflightRefresh = null;
      });
    }
    return this.inflightRefresh;
  }

  private async doRefresh(): Promise<SubscriptionSnapshot> {
    await this.touchClock();

    if (!this.adapter.isAvailable()) {
      this.verified = false;
      this.isOffline = false;
      this.syncState = 'error';
      return this.publish(await this.readCacheForIdentity());
    }

    if (!(await this.connectivity.isOnline())) {
      this.verified = false;
      this.isOffline = true;
      this.syncState = 'offline';
      return this.publish(await this.readCacheForIdentity());
    }

    try {
      await this.readAppUserId();
      return await this.applyCustomerInfo(await this.adapter.getCustomerInfo({ fresh: true }));
    } catch (error) {
      const kind = error instanceof RevenueCatError ? error.kind : 'unknown';
      this.verified = false;
      this.isOffline = kind !== 'not_configured';
      this.syncState = kind === 'network' || kind === 'store_unavailable' ? 'offline' : 'error';
      return this.publish(await this.readCacheForIdentity());
    }
  }

  /**
   * Maps a CustomerInfo for the current App User ID to the normalized state,
   * persists it under that ID and publishes it. An answer that isn't fresh
   * (the SDK's offline cache) never replaces an active paid plan RevenueCat
   * already verified for the same ID; it can only advance the clock.
   */
  private async applyCustomerInfo(info: CustomerInfoLike): Promise<SubscriptionSnapshot> {
    const now = this.now();
    // RevenueCat's own timestamp is the trusted clock. If it's far from the
    // device clock this answer came from the SDK's offline cache (or the
    // device clock is wrong): still usable, but not "verified just now".
    const serverNow = info.requestDateMillis ?? now;
    const fresh = Math.abs(now - serverNow) <= FRESH_TOLERANCE_MS;
    const normalized = normalizeCustomerInfo(info, serverNow);
    const appUserId = this.appUserId;
    let kept = false;

    const record = await this.cache.update((current) => {
      const sameIdentity = appUserId === null || current.revenueCatUserId === null || current.revenueCatUserId === appUserId;
      if (!fresh && sameIdentity && current.source === 'revenuecat' && current.isActive && isPaidPlan(current.plan)) {
        kept = true;
        return { ...current, clockHighWaterMs: Math.max(current.clockHighWaterMs, now) };
      }
      return {
        ...normalized,
        // A fresh answer also heals a high-water mark poisoned by a clock that was once set far ahead.
        clockHighWaterMs: fresh ? serverNow : Math.max(current.clockHighWaterMs, now),
        usage: current.usage,
        revenueCatUserId: appUserId ?? current.revenueCatUserId,
        // Only a fresh answer counts as a verification; the SDK's cached answer never does.
        lastVerifiedAt: fresh ? serverNow : sameIdentity ? current.lastVerifiedAt : null,
        firstLaunchAt: current.firstLaunchAt,
      };
    });

    this.verified = fresh;
    this.isOffline = !fresh;
    this.syncState = fresh ? 'verified' : 'offline';
    if (kept) {
      return this.publish(record);
    }
    this.managementUrl = playManagementUrlFor(info);
    this.activeStore = info.entitlements.active[REVENUECAT_ENTITLEMENT_ID]?.store ?? null;
    return this.publish(record);
  }

  /**
   * Loads (and caches in memory) the purchasable packages. Rejects with
   * `RevenueCatError`: `not_configured` (no usable SDK in this build),
   * `network` (offline / unreachable), `configuration` (RevenueCat has no
   * usable Offering). Callers keep showing the configured fallback prices.
   */
  async getOfferings(force = false): Promise<StorePackage[]> {
    if (!force && this.offerings) {
      return this.offerings;
    }
    if (!this.adapter.isAvailable()) {
      throw new RevenueCatError(
        'not_configured',
        this.adapter.getUnavailableReason() ?? 'In-app subscriptions are not available in this build.',
      );
    }
    if (!(await this.connectivity.isOnline())) {
      throw new RevenueCatError('network', 'You are offline.');
    }
    this.offerings = await this.adapter.getOfferings();
    return this.offerings;
  }

  async purchase(plan: PaidPlanId, period: BillingPeriod): Promise<PurchaseOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable', reason: this.adapter.getUnavailableReason() };
    }
    const product = PLAN_CONFIG[plan].products?.[period];
    if (!product) {
      return { status: 'product_unavailable' };
    }

    if (!(await this.connectivity.isOnline())) {
      return { status: 'network_error' };
    }
    await this.readAppUserId();

    // What the user owns now comes from RevenueCat's latest CustomerInfo —
    // never from the tapped card, the target package or a possibly stale
    // local snapshot. A failure here leaves the current plan untouched.
    let ownedInfo: CustomerInfoLike;
    try {
      ownedInfo = await this.adapter.getCustomerInfo();
    } catch (error) {
      return this.purchaseFailure(error);
    }
    const current = await this.applyCustomerInfo(ownedInfo);
    const owned = resolveActiveProduct(ownedInfo);
    const currentRef = { plan: current.subscription.plan, period: current.subscription.billingPeriod };
    const target = { plan, period };
    const targetProductId = product.productId;

    // Real store prices when offerings are loaded (see `planChangeKind`'s doc
    // comment) — falls back to ranking by tier when they aren't.
    const currentPackage = isPaidPlan(currentRef.plan)
      ? this.offerings?.find((pkg) => pkg.plan === currentRef.plan && pkg.period === currentRef.period) ?? null
      : null;
    const targetPackage = this.offerings?.find((pkg) => pkg.plan === plan && pkg.period === period) ?? null;
    const kind: PlanChangeKind = planChangeKind(currentRef, target, { current: currentPackage, target: targetPackage });
    if (kind === 'same' || ownsProduct(ownedInfo, targetProductId)) {
      return { status: 'already_subscribed', snapshot: current };
    }

    // Google Play: switching must replace the subscription the user actually
    // owns, or they'd pay for two. RevenueCat Test Store: it cannot replace a
    // subscription at all — its `findPurchaseInPurchaseHistory` always fails
    // with PurchaseNotAllowedError — so the target is bought as a plain
    // purchase and the old test subscription runs out on its own.
    const store = this.adapter.getStoreKind();
    let change: ProductChange | undefined;
    if (owned && store === 'google_play' && (kind === 'immediate' || kind === 'deferred')) {
      change = { oldProductIdentifier: subscriptionIdOf(owned.productId), timing: kind };
    }
    this.log(
      describePlanChange({
        store,
        info: ownedInfo,
        owned,
        currentRef,
        target,
        targetProductId,
        targetPackageId: targetPackage?.packageId ?? product.packageId,
        type: planChangeType(currentRef, target),
        kind,
        change,
      }),
    );

    try {
      let info = await this.adapter.purchase(product.packageId, change);
      let snapshot = await this.applyCustomerInfo(info);
      if (change?.timing === 'deferred') {
        // Google Play accepted the change; the current plan continues until renewal.
        return { status: 'scheduled', snapshot };
      }
      if (!ownsProduct(info, targetProductId)) {
        // The purchase result can lag RevenueCat's backend by a moment: ask
        // for a fresh CustomerInfo once before calling it pending.
        try {
          info = await this.adapter.getCustomerInfo();
          snapshot = await this.applyCustomerInfo(info);
        } catch {
          // Keep the purchase-result snapshot; the CustomerInfo listener will catch up.
        }
      }
      // Never report success on the strength of the store call alone:
      // RevenueCat must list the bought product as an active subscription.
      if (!ownsProduct(info, targetProductId) || !snapshot.subscription.isActive) {
        return { status: 'pending' };
      }
      if (store === 'test_store' && planRank(snapshot.subscription.plan) > planRank(plan)) {
        return { status: 'test_store_overlap', snapshot };
      }
      return { status: 'success', snapshot };
    } catch (error) {
      return this.purchaseFailure(error);
    }
  }

  private async purchaseFailure(error: unknown): Promise<PurchaseOutcome> {
    if (!(error instanceof RevenueCatError)) {
      return { status: 'failed', message: error instanceof Error ? error.message : 'The purchase could not be completed.' };
    }
    switch (error.kind) {
      case 'cancelled':
        return { status: 'cancelled' };
      case 'network':
        return { status: 'network_error' };
      case 'store_unavailable':
        return { status: 'store_unavailable' };
      case 'product_unavailable':
        return { status: 'product_unavailable' };
      case 'pending':
        return { status: 'pending' };
      case 'not_configured':
        return { status: 'unavailable', reason: error.message };
      case 'configuration':
        return { status: 'product_unavailable' };
      case 'already_purchased':
      case 'receipt_in_use': {
        // Google Play says this Play account owns it. Only call it "already
        // subscribed" if RevenueCat agrees for *this* App User ID; otherwise it
        // belongs to another one (e.g. the ID before a reinstall).
        const snapshot = await this.refresh('screen');
        return snapshot.subscription.isActive && isPaidPlan(snapshot.plan)
          ? { status: 'already_subscribed', snapshot }
          : { status: 'owned_by_other_account', snapshot };
      }
      default:
        return { status: 'failed', message: error.message };
    }
  }

  /**
   * Restore Purchases. Only ever called from a user tap: depending on
   * RevenueCat's restore behavior it can move the Play purchase from another
   * App User ID to this one, so the UI confirms first when that can happen
   * (see `useSubscription().restoreMayMoveSubscription`).
   */
  async restore(): Promise<RestoreOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable', reason: this.adapter.getUnavailableReason() };
    }
    if (!(await this.connectivity.isOnline())) {
      return { status: 'network_error' };
    }
    const before = this.snapshot.subscription;
    try {
      await this.readAppUserId();
      const snapshot = await this.applyCustomerInfo(await this.adapter.restore());
      if (!snapshot.subscription.isActive) {
        return { status: 'nothing_to_restore', snapshot };
      }
      if (before.isActive && before.plan === snapshot.subscription.plan) {
        return { status: 'already_active', snapshot };
      }
      return { status: 'restored', snapshot };
    } catch (error) {
      if (error instanceof RevenueCatError) {
        if (error.kind === 'network') return { status: 'network_error' };
        if (error.kind === 'store_unavailable') return { status: 'store_unavailable' };
        if (error.kind === 'not_configured') return { status: 'unavailable', reason: error.message };
        if (error.kind === 'receipt_in_use') return { status: 'receipt_in_use' };
      }
      return { status: 'failed', message: error instanceof Error ? error.message : 'Purchases could not be restored.' };
    }
  }

  /**
   * Presents RevenueCat's hosted Paywall UI (the multi-tier paywall built in
   * the RevenueCat dashboard for the `metriqo_premium` Offering — this doesn't pick a
   * plan, the paywall does). `'purchased'`/`'restored'` are trusted as-is:
   * unlike `purchase()`, the SDK's own paywall already confirmed the
   * entitlement before resolving, so no extra "did it really activate?"
   * check is needed.
   */
  async presentPaywall(): Promise<PaywallOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable' };
    }
    try {
      const result = await this.adapter.presentPaywall();
      if (result === 'purchased' || result === 'restored') {
        const snapshot = await this.refresh('screen');
        return { status: result, snapshot };
      }
      if (result === 'error') {
        return { status: 'failed', message: 'The paywall could not be shown.' };
      }
      return { status: result };
    } catch (error) {
      if (error instanceof RevenueCatError && error.kind === 'not_configured') {
        return { status: 'unavailable' };
      }
      return { status: 'failed', message: error instanceof Error ? error.message : 'The paywall could not be shown.' };
    }
  }

  /**
   * Presents RevenueCat's hosted Customer Center (manage/cancel/get help).
   * Any change made inside it also reaches `startListening()`'s
   * `addCustomerInfoListener`, but this refreshes explicitly too so the
   * snapshot is current the moment the caller resumes, without waiting on
   * that push.
   */
  async presentCustomerCenter(): Promise<CustomerCenterOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable' };
    }
    try {
      await this.adapter.presentCustomerCenter();
      await this.refresh('screen');
      return { status: 'shown' };
    } catch (error) {
      if (error instanceof RevenueCatError && error.kind === 'not_configured') {
        return { status: 'unavailable' };
      }
      return { status: 'failed', message: error instanceof Error ? error.message : 'Could not open support options.' };
    }
  }

  /**
   * Logs RevenueCat in as `appUserId` (a signed-in account's derived ID).
   * Decided from the SDK's real App User ID, not from anything Metriqo
   * stored, so it is a no-op when the SDK is already on it. RevenueCat only
   * merges when the current ID is anonymous (see `RevenueCatAdapter.logIn`).
   * While the switch runs, listener updates are dropped. Without a
   * connection the identify is remembered and retried when it returns.
   */
  async identifyUser(appUserId: string): Promise<IdentifyOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable' };
    }
    if ((await this.readAppUserId()) === appUserId) {
      this.pendingIdentity = null;
      return { status: 'already_identified', snapshot: this.snapshot };
    }
    if (!(await this.connectivity.isOnline())) {
      this.pendingIdentity = appUserId;
      return { status: 'network_error' };
    }
    return this.switchIdentity(async () => {
      try {
        const info = await this.adapter.logIn(appUserId);
        this.appUserId = appUserId;
        this.pendingIdentity = null;
        return { status: 'identified', snapshot: await this.applyCustomerInfo(info) };
      } catch (error) {
        if (error instanceof RevenueCatError) {
          if (error.kind === 'network') {
            this.pendingIdentity = appUserId;
            return { status: 'network_error' };
          }
          if (error.kind === 'not_configured') return { status: 'unavailable' };
        }
        return { status: 'failed', message: error instanceof Error ? error.message : 'Could not identify this account.' };
      }
    });
  }

  /**
   * Returns RevenueCat to a fresh anonymous ID (Sign Out) and re-reads the
   * plan for it, so a paid plan never lingers. Needs a connection: when
   * RevenueCat can't confirm the switch, nothing changes and the caller must
   * not sign out locally.
   */
  async clearIdentity(): Promise<ClearIdentityOutcome> {
    if (!this.adapter.isAvailable()) {
      return { status: 'unavailable' };
    }
    this.pendingIdentity = null;
    const current = await this.readAppUserId();
    if (current !== null && isAnonymousAppUserId(current)) {
      return { status: 'cleared', snapshot: this.snapshot };
    }
    if (!(await this.connectivity.isOnline())) {
      return { status: 'network_error' };
    }
    return this.switchIdentity(async () => {
      try {
        const info = await this.adapter.logOut();
        this.appUserId = null;
        await this.readAppUserId();
        return { status: 'cleared', snapshot: await this.applyCustomerInfo(info) };
      } catch (error) {
        if (error instanceof RevenueCatError && error.kind === 'network') return { status: 'network_error' };
        return { status: 'failed', message: error instanceof Error ? error.message : 'Could not sign out of subscriptions.' };
      }
    });
  }

  private async switchIdentity<T>(run: () => Promise<T>): Promise<T> {
    this.switchingIdentity = true;
    this.identityEpoch += 1;
    try {
      return await run();
    } finally {
      this.switchingIdentity = false;
      this.identityEpoch += 1;
    }
  }

  /**
   * Starts the background refresh triggers that don't depend on a screen:
   * RevenueCat pushing a CustomerInfo update (renewal, cancellation, refund,
   * a purchase made elsewhere) and connectivity returning, which also
   * retries an identify that failed offline. Returns a stop function.
   */
  startListening(): () => void {
    const stopInfo = this.adapter.addCustomerInfoListener((info) => {
      this.applyListenerUpdate(info).catch(() => undefined);
    });
    const stopNetwork = this.connectivity.subscribe((online) => {
      if (online) {
        const identify = this.pendingIdentity ? this.identifyUser(this.pendingIdentity) : Promise.resolve();
        identify
          .catch(() => undefined)
          .then(() => this.refresh('connectivity'))
          .catch(() => undefined);
      } else {
        this.verified = false;
        this.isOffline = true;
        this.syncState = 'offline';
        this.publish(this.record);
      }
    });
    return () => {
      stopInfo();
      stopNetwork();
    };
  }

  /**
   * A pushed update carries no App User ID, so it is applied only when no
   * identity switch ran or started meanwhile and the SDK is still on the ID
   * this service knows. Anything else is dropped; the switch itself applies
   * the new identity's own CustomerInfo.
   */
  private async applyListenerUpdate(info: CustomerInfoLike): Promise<void> {
    const epoch = this.identityEpoch;
    if (this.switchingIdentity) {
      return;
    }
    const known = this.appUserId;
    const current = await this.adapter.getAppUserID();
    if (this.switchingIdentity || epoch !== this.identityEpoch || (known !== null && current !== known)) {
      return;
    }
    this.appUserId = current;
    await this.applyCustomerInfo(info);
  }
}

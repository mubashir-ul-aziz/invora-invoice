import type { CustomerInfoLike } from '@/domain/subscription/entitlementMapping';
import type { BillingPeriod, PaidPlanId } from '@/domain/subscription/plans';

import type { RevenueCatStoreKind } from './revenueCatConfig';

/** Everything that can go wrong talking to RevenueCat/Google Play, normalized so nothing above the adapter sees SDK error codes. */
export type RevenueCatErrorKind =
  | 'cancelled'
  | 'network'
  | 'store_unavailable'
  | 'product_unavailable'
  | 'already_purchased'
  /** The store receipt is attached to a different RevenueCat App User ID (RECEIPT_ALREADY_IN_USE / RECEIPT_IN_USE_BY_OTHER_SUBSCRIBER). */
  | 'receipt_in_use'
  | 'pending'
  | 'not_allowed'
  /** No usable SDK in this build (no public key for this build type, unsupported platform, native module missing). */
  | 'not_configured'
  /** The SDK is running but RevenueCat rejected the setup: invalid key, no Offering, Offering without the expected packages/products. */
  | 'configuration'
  | 'unknown';

export class RevenueCatError extends Error {
  readonly kind: RevenueCatErrorKind;

  constructor(kind: RevenueCatErrorKind, message: string) {
    super(message);
    this.name = 'RevenueCatError';
    this.kind = kind;
  }
}

/** RevenueCat's prefix for the anonymous App User IDs the SDK generates on its own. */
export const ANONYMOUS_APP_USER_ID_PREFIX = '$RCAnonymousID:';

export function isAnonymousAppUserId(appUserId: string): boolean {
  return appUserId.startsWith(ANONYMOUS_APP_USER_ID_PREFIX);
}

/** One purchasable RevenueCat package, mapped onto an Metriqo plan + billing period. */
export interface StorePackage {
  plan: PaidPlanId;
  period: BillingPeriod;
  /** RevenueCat package identifier, e.g. `starter_monthly`. */
  packageId: string;
  storeProductId: string;
  /** Localized, store-formatted price — the only price shown to the user once offerings load. */
  priceString: string;
  /** Price in millionths of `currencyCode`, for savings arithmetic. */
  priceMicros: number;
  currencyCode: string;
}

/**
 * Tells Google Play to replace the user's existing subscription instead of
 * creating a second one. Google Play only: the RevenueCat Test Store can't
 * look up the old purchase (its `findPurchaseInPurchaseHistory` always fails
 * with `PurchaseNotAllowedError`), so a Test Store purchase never carries one.
 */
export interface ProductChange {
  /** The subscription the user owns now, from RevenueCat's CustomerInfo — e.g. `metriqo_starter_monthly`. Never the product being bought. */
  oldProductIdentifier: string;
  timing: 'immediate' | 'deferred';
}

/** The RevenueCat `STORE_REPLACEMENT_MODE` used for each change timing (Google's recommended modes: prorated upgrade now, downgrade at renewal). */
export const REPLACEMENT_MODE_FOR_TIMING = {
  immediate: 'WITH_TIME_PRORATION',
  deferred: 'DEFERRED',
} as const satisfies Record<ProductChange['timing'], string>;

/**
 * How RevenueCat's hosted Paywall UI (`react-native-purchases-ui`) was left.
 * `purchased`/`restored` mean the SDK itself confirmed the entitlement before
 * closing the paywall — no separate "was it really active?" check is needed
 * the way `RevenueCatAdapter.purchase()` requires one.
 */
export type PaywallPresentationResult = 'purchased' | 'restored' | 'cancelled' | 'not_presented' | 'error';

/**
 * The single seam between Metriqo and the RevenueCat SDK. Everything above it
 * (`SubscriptionService`, stores, screens) speaks only these types, so the
 * SDK stays swappable/mockable and never leaks into UI or domain code.
 * RevenueCat is the subscription authority; Google Play performs the actual
 * transaction. Metriqo never sees card or payment details.
 */
export interface RevenueCatAdapter {
  /** False when there's no public API key, the platform isn't Android/iOS, or the native module isn't in this build (e.g. Expo Go). Nothing else may be called then. */
  isAvailable(): boolean;
  /** Which store this build talks to (`test_store` in development, `google_play` in release); null when unavailable. */
  getStoreKind(): RevenueCatStoreKind | null;
  /** Developer-facing reason `isAvailable()` is false (never contains a full API key); null when available. */
  getUnavailableReason(): string | null;
  /**
   * `fresh` drops the SDK's own CustomerInfo cache first (it otherwise serves
   * an answer up to ~5 minutes old), so a renewal/expiry RevenueCat already
   * knows about is seen immediately.
   */
  getCustomerInfo(options?: { fresh?: boolean }): Promise<CustomerInfoLike>;
  getOfferings(): Promise<StorePackage[]>;
  /** Starts Google Play's purchase sheet for a package and resolves with RevenueCat's CustomerInfo. Rejects with `RevenueCatError`. */
  purchase(packageId: string, change?: ProductChange): Promise<CustomerInfoLike>;
  restore(): Promise<CustomerInfoLike>;
  /** Returns an unsubscribe function. */
  addCustomerInfoListener(listener: (info: CustomerInfoLike) => void): () => void;
  /**
   * The App User ID the SDK is using right now (`$RCAnonymousID:…` for a
   * guest). Local, no network. This, not anything Metriqo stored, is the
   * truth about which RevenueCat customer the app is talking to.
   */
  getAppUserID(): Promise<string>;
  /**
   * Switches the RevenueCat identity to `appUserId`. RevenueCat merges only
   * when the current ID is anonymous: an unseen `appUserId` is aliased to
   * the anonymous customer, so its purchases come along. From an identified
   * ID it simply switches and nothing is carried over. A no-op when already
   * `appUserId`.
   */
  logIn(appUserId: string): Promise<CustomerInfoLike>;
  /** Returns RevenueCat to a fresh anonymous identity. Rejects when the current ID is already anonymous. */
  logOut(): Promise<CustomerInfoLike>;
  /**
   * Presents RevenueCat's hosted Paywall UI for the `metriqo_premium` Offering
   * (the one holding all eight packages) — the multi-tier paywall built in
   * the RevenueCat dashboard picks the plan; this call doesn't. Rejects with
   * `RevenueCatError` only when the paywall couldn't be shown at all (e.g.
   * not configured); a normal dismissal resolves with `'cancelled'`.
   */
  presentPaywall(): Promise<PaywallPresentationResult>;
  /**
   * Presents RevenueCat's hosted Customer Center (manage/cancel/get help).
   * Resolves once the user closes it. Any change made inside it (a
   * cancellation, a plan switch) reaches `SubscriptionService` the same way
   * as any other RevenueCat-initiated change: through `addCustomerInfoListener`.
   */
  presentCustomerCenter(): Promise<void>;
}

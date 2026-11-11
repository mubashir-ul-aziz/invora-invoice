import type { CustomerInfoLike } from '@/domain/subscription/entitlementMapping';
import {
  PAID_PLAN_IDS,
  BILLING_PERIODS,
  PLAN_CONFIG,
  type BillingPeriod,
  type PaidPlanId,
} from '@/domain/subscription/plans';

import {
  ANONYMOUS_APP_USER_ID_PREFIX,
  RevenueCatError,
  isAnonymousAppUserId,
  type PaywallPresentationResult,
  type ProductChange,
  type RevenueCatAdapter,
  type RevenueCatErrorKind,
  type StorePackage,
} from './RevenueCatAdapter';
import type { RevenueCatStoreKind } from './revenueCatConfig';

export const EMPTY_CUSTOMER_INFO: CustomerInfoLike = { entitlements: { active: {}, all: {} } };

/**
 * Test-only stand-in for what a store would return for each package. The app
 * itself has no local prices — real ones come from the RevenueCat Offering.
 */
const FAKE_STORE_PRICES_USD: Record<PaidPlanId, Record<BillingPeriod, number>> = {
  starter: { monthly: 5, yearly: 48 },
  business: { monthly: 10, yearly: 96 },
  pro: { monthly: 15, yearly: 144 },
  unlimited: { monthly: 20, yearly: 192 },
};

export function buildFakePackages(): StorePackage[] {
  const packages: StorePackage[] = [];
  for (const plan of PAID_PLAN_IDS) {
    for (const period of BILLING_PERIODS) {
      const usd = FAKE_STORE_PRICES_USD[plan][period];
      packages.push({
        plan,
        period,
        packageId: PLAN_CONFIG[plan].products![period].packageId,
        storeProductId: PLAN_CONFIG[plan].products![period].productId,
        priceString: `$${usd.toFixed(2)}`,
        priceMicros: usd * 1_000_000,
        currencyCode: 'USD',
      });
    }
  }
  return packages;
}

/** What RevenueCat's "Restore behavior" project setting does with a receipt another App User ID owns. */
export type FakeRestoreBehavior = 'transfer' | 'keep_with_original';

/**
 * RevenueCat's servers plus the device's Google Play account, shared by every
 * install made from the same backend. Customers are keyed by App User ID; the
 * Play receipt remembers which App User ID it is attached to. A reinstall is
 * a new `FakeRevenueCatAdapter` over the same backend (`reinstall()`).
 */
export class FakeRevenueCatBackend {
  readonly customers = new Map<string, CustomerInfoLike>();
  /** The active Google Play purchase on this Play account, and the App User ID it belongs to. Test Store purchases leave none. */
  receipt: { info: CustomerInfoLike; ownerAppUserId: string } | null = null;
  restoreBehavior: FakeRestoreBehavior = 'transfer';
  private anonymousCount = 0;

  newAnonymousId(): string {
    this.anonymousCount += 1;
    return `${ANONYMOUS_APP_USER_ID_PREFIX}fake${this.anonymousCount}`;
  }

  customer(appUserId: string): CustomerInfoLike {
    return this.customers.get(appUserId) ?? EMPTY_CUSTOMER_INFO;
  }
}

function hasActiveEntitlement(info: CustomerInfoLike): boolean {
  return Object.values(info.entitlements.active).some((entitlement) => entitlement.isActive);
}

/**
 * In-memory stand-in for one install of the RevenueCat SDK — no SDK, no
 * network. It models what the real SDK does with identity: each install
 * starts on its own anonymous App User ID, `logIn` merges only from an
 * anonymous ID, `logOut` gives a new anonymous ID, and `restore` moves the
 * Play receipt under the backend's restore behavior. Tests also script its
 * answers (`setCustomerInfo`, `failNext`, `onPurchase`) to drive
 * `SubscriptionService` through every outcome deterministically.
 */
export class FakeRevenueCatAdapter implements RevenueCatAdapter {
  available = true;
  storeKind: RevenueCatStoreKind = 'test_store';
  unavailableReason = 'No RevenueCat key in this bundle.';
  packages: StorePackage[] = buildFakePackages();
  /** What `restore()` resolves with, overriding the receipt model; null = use the receipt model. */
  restoreResult: CustomerInfoLike | null = null;
  /** What `purchase()` resolves with, given the package; defaults to leaving customer info unchanged. */
  onPurchase: ((packageId: string, change?: ProductChange) => CustomerInfoLike) | null = null;
  /** What `presentPaywall()` resolves with; defaults to the user dismissing it. */
  paywallResult: PaywallPresentationResult = 'cancelled';
  /** What customer info looks like after `presentPaywall()` resolves `'purchased'`/`'restored'`; defaults to leaving it unchanged. */
  onPaywallPresented: (() => CustomerInfoLike) | null = null;
  /** The App User ID this install's SDK is using. */
  appUserId: string;

  readonly calls = {
    getCustomerInfo: 0,
    freshCustomerInfo: 0,
    getOfferings: 0,
    purchase: [] as { packageId: string; change?: ProductChange }[],
    restore: 0,
    logIn: [] as string[],
    logOut: 0,
    presentPaywall: 0,
    presentCustomerCenter: 0,
  };

  private failures: RevenueCatErrorKind[] = [];
  private purchaseFailures: RevenueCatErrorKind[] = [];
  private listeners = new Set<(info: CustomerInfoLike) => void>();

  /** `appUserId` is the SDK identity the install starts with: omit it for a fresh install (anonymous). */
  constructor(
    readonly backend: FakeRevenueCatBackend = new FakeRevenueCatBackend(),
    appUserId?: string,
  ) {
    this.appUserId = appUserId ?? backend.newAnonymousId();
  }

  /**
   * Uninstall + reinstall on the same device and Play account. The new SDK
   * starts anonymous, unless `keepSdkIdentity` models Android Auto Backup
   * restoring the SDK's SharedPreferences (audit 3.2).
   */
  reinstall(options: { keepSdkIdentity?: boolean } = {}): FakeRevenueCatAdapter {
    const next = new FakeRevenueCatAdapter(this.backend, options.keepSdkIdentity ? this.appUserId : undefined);
    next.storeKind = this.storeKind;
    next.available = this.available;
    return next;
  }

  /** The current App User ID's customer record on the backend. */
  get customerInfo(): CustomerInfoLike {
    return this.backend.customer(this.appUserId);
  }

  set customerInfo(info: CustomerInfoLike) {
    this.backend.customers.set(this.appUserId, info);
  }

  /** The next SDK call (of any kind) rejects with this error kind. */
  failNext(kind: RevenueCatErrorKind): void {
    this.failures.push(kind);
  }

  /**
   * The next `purchase()` call rejects with this error kind. Unlike
   * `failNext`, it isn't consumed by the CustomerInfo fetch that
   * `SubscriptionService.purchase()` makes before buying.
   */
  failNextPurchase(kind: RevenueCatErrorKind): void {
    this.purchaseFailures.push(kind);
  }

  setCustomerInfo(info: CustomerInfoLike): void {
    this.customerInfo = info;
  }

  /** Simulates RevenueCat pushing a CustomerInfo update to the SDK's listener. */
  emit(info: CustomerInfoLike): void {
    this.customerInfo = info;
    this.listeners.forEach((listener) => listener(info));
  }

  /** Test helper: seeds the backend record of an App User ID RevenueCat already knows (e.g. one used on another device). */
  seedCustomerForUser(appUserId: string, info: CustomerInfoLike): void {
    this.backend.customers.set(appUserId, info);
  }

  isAvailable(): boolean {
    return this.available;
  }

  getStoreKind(): RevenueCatStoreKind | null {
    return this.available ? this.storeKind : null;
  }

  getUnavailableReason(): string | null {
    return this.available ? null : this.unavailableReason;
  }

  private maybeFail(): void {
    const kind = this.failures.shift();
    if (kind) {
      throw new RevenueCatError(kind, `fake ${kind} error`);
    }
  }

  async getAppUserID(): Promise<string> {
    if (!this.available) {
      throw new RevenueCatError('not_configured', this.unavailableReason);
    }
    return this.appUserId;
  }

  async getCustomerInfo(options?: { fresh?: boolean }): Promise<CustomerInfoLike> {
    this.calls.getCustomerInfo += 1;
    if (options?.fresh) this.calls.freshCustomerInfo += 1;
    this.maybeFail();
    return this.customerInfo;
  }

  async getOfferings(): Promise<StorePackage[]> {
    this.calls.getOfferings += 1;
    this.maybeFail();
    return this.packages;
  }

  async purchase(packageId: string, change?: ProductChange): Promise<CustomerInfoLike> {
    this.calls.purchase.push({ packageId, change });
    this.maybeFail();
    const purchaseFailure = this.purchaseFailures.shift();
    if (purchaseFailure) {
      throw new RevenueCatError(purchaseFailure, `fake ${purchaseFailure} error`);
    }
    if (!this.packages.some((pkg) => pkg.packageId === packageId)) {
      throw new RevenueCatError('product_unavailable', 'unknown package');
    }
    if (this.onPurchase) {
      this.customerInfo = this.onPurchase(packageId, change);
      if (this.storeKind === 'google_play') {
        this.backend.receipt = { info: this.customerInfo, ownerAppUserId: this.appUserId };
      }
    }
    return this.customerInfo;
  }

  async restore(): Promise<CustomerInfoLike> {
    this.calls.restore += 1;
    this.maybeFail();
    if (this.restoreResult) {
      this.customerInfo = this.restoreResult;
      return this.customerInfo;
    }
    const receipt = this.backend.receipt;
    if (!receipt || receipt.ownerAppUserId === this.appUserId) {
      return this.customerInfo;
    }
    if (this.backend.restoreBehavior === 'keep_with_original') {
      throw new RevenueCatError('receipt_in_use', 'fake receipt_in_use error');
    }
    // "Transfer to new App User ID": the previous owner loses the entitlement, this ID gains it.
    this.backend.customers.set(receipt.ownerAppUserId, EMPTY_CUSTOMER_INFO);
    this.customerInfo = receipt.info;
    receipt.ownerAppUserId = this.appUserId;
    return this.customerInfo;
  }

  addCustomerInfoListener(listener: (info: CustomerInfoLike) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async logIn(appUserId: string): Promise<CustomerInfoLike> {
    this.calls.logIn.push(appUserId);
    this.maybeFail();
    if (appUserId === this.appUserId) {
      return this.customerInfo;
    }
    const from = this.appUserId;
    if (isAnonymousAppUserId(from)) {
      // Merges only from an anonymous ID: an unseen ID is aliased to it, and
      // an existing ID with nothing active picks up its purchases.
      const anonymous = this.backend.customer(from);
      const target = this.backend.customers.get(appUserId);
      if (!target || (!hasActiveEntitlement(target) && hasActiveEntitlement(anonymous))) {
        this.backend.customers.set(appUserId, anonymous);
        if (this.backend.receipt?.ownerAppUserId === from) {
          this.backend.receipt.ownerAppUserId = appUserId;
        }
      }
    }
    this.appUserId = appUserId;
    return this.customerInfo;
  }

  async logOut(): Promise<CustomerInfoLike> {
    this.calls.logOut += 1;
    this.maybeFail();
    if (isAnonymousAppUserId(this.appUserId)) {
      throw new RevenueCatError('unknown', 'LogOut was called but the current user is anonymous.');
    }
    this.appUserId = this.backend.newAnonymousId();
    return this.customerInfo;
  }

  async presentPaywall(): Promise<PaywallPresentationResult> {
    this.calls.presentPaywall += 1;
    this.maybeFail();
    if ((this.paywallResult === 'purchased' || this.paywallResult === 'restored') && this.onPaywallPresented) {
      this.customerInfo = this.onPaywallPresented();
    }
    return this.paywallResult;
  }

  async presentCustomerCenter(): Promise<void> {
    this.calls.presentCustomerCenter += 1;
    this.maybeFail();
  }
}

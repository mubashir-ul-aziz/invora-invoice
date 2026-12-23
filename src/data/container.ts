import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { Linking, Platform } from 'react-native';

import { getReferralLinks } from '@/domain/referral/referralConfig';
import { getPlayStoreUrls } from '@/domain/review/reviewPolicy';
import { assertBusinessWritable } from '@/state/businessWriteGuard';

import type { BusinessRepository } from './business/BusinessRepository';
import { SqliteBusinessRepository } from './business/SqliteBusinessRepository';
import type { BusinessCardRepository } from './businessCard/BusinessCardRepository';
import { SqliteBusinessCardRepository } from './businessCard/SqliteBusinessCardRepository';
import {
  guardBackupRepository,
  guardBusinessCardRepository,
  guardBusinessRepository,
  guardCustomerRepository,
  guardInvoiceRepository,
  guardItemRepository,
  guardPaymentMethodRepository,
  guardPaymentRepository,
} from './guard/businessWriteGuards';
import type { CustomerRepository } from './customer/CustomerRepository';
import { SqliteCustomerRepository } from './customer/SqliteCustomerRepository';
import type { CustomerActivityRepository } from './customerActivity/CustomerActivityRepository';
import { InvoiceBackedCustomerActivityRepository } from './customerActivity/InvoiceBackedCustomerActivityRepository';
import type { DashboardRepository } from './dashboard/DashboardRepository';
import { SqliteDashboardRepository } from './dashboard/SqliteDashboardRepository';
import type { InvoiceRepository } from './invoice/InvoiceRepository';
import { SqliteInvoiceRepository } from './invoice/SqliteInvoiceRepository';
import type { ItemRepository } from './item/ItemRepository';
import { SqliteItemRepository } from './item/SqliteItemRepository';
import type { PaymentRepository } from './payment/PaymentRepository';
import { SqlitePaymentRepository } from './payment/SqlitePaymentRepository';
import type { PaymentMethodRepository } from './paymentMethod/PaymentMethodRepository';
import { SqlitePaymentMethodRepository } from './paymentMethod/SqlitePaymentMethodRepository';
import { PaymentBackedPaymentTotalsRepository } from './paymentTotals/PaymentBackedPaymentTotalsRepository';
import type { PaymentTotalsRepository } from './paymentTotals/PaymentTotalsRepository';
import type { OnboardingRepository } from './onboarding/OnboardingRepository';
import { SqliteOnboardingRepository } from './onboarding/SqliteOnboardingRepository';
import { ExpoPdfService } from './pdf/ExpoPdfService';
import { WebPdfService } from './pdf/WebPdfService';
import { SqliteThemeRepository } from './theme/SqliteThemeRepository';
import type { ThemeRepository } from './theme/ThemeRepository';
import { ReviewService } from './review/ReviewService';
import { SqliteReviewRepository } from './review/SqliteReviewRepository';
import { expoStoreReviewClient } from './review/StoreReviewClient';
import type { PdfService } from './pdf/PdfService';
import { LocalShareLinkService } from './shareLink/LocalShareLinkService';
import type { ShareLinkService } from './shareLink/ShareLinkService';
import { ExpoBiometricService } from './security/ExpoBiometricService';
import type { BiometricService } from './security/BiometricService';
import { PinService } from './security/PinService';
import { SqliteAppPinRepository } from './security/SqliteAppPinRepository';
import { SqliteSecurityRepository } from './security/SqliteSecurityRepository';
import type { SecurityRepository } from './security/SecurityRepository';
import { AutoBackupScheduler } from './backup/AutoBackupScheduler';
import { BackupOperationLock } from './backup/BackupOperationLock';
import { BackupPayloadService } from './backup/BackupPayloadService';
import type { BackupStateRepository } from './backup/BackupStateRepository';
import { expoContentHasher } from './backup/ExpoContentHasher';
import { SqliteBackupStateRepository } from './backup/SqliteBackupStateRepository';
import { BackupRestoreService } from './backup/BackupRestoreService';
import { BackupService } from './backup/BackupService';
import { LocalBackupService } from './backup/LocalBackupService';
import type { BackupAssetStore } from './backup/files/BackupAssetStore';
import type { BackupFileExchange } from './backup/files/BackupFileExchange';
import { ExpoBackupAssetStore } from './backup/files/ExpoBackupAssetStore';
import { ExpoBackupFileExchange } from './backup/files/ExpoBackupFileExchange';
import { ExpoLocalBackupFileStore } from './backup/files/ExpoLocalBackupFileStore';
import type { LocalBackupFileStore } from './backup/files/LocalBackupFileStore';
import type { BackupLogRepository } from './backup/BackupLogRepository';
import { SqliteBackupLogRepository } from './backup/SqliteBackupLogRepository';
import type { BackupRepository } from './backup/BackupRepository';
import { SqliteBackupRepository } from './backup/SqliteBackupRepository';
import type { BackupSettingsRepository } from './backup/BackupSettingsRepository';
import { SqliteBackupSettingsRepository } from './backup/SqliteBackupSettingsRepository';
import { createExpoDriveRuntime } from './backup/googleDrive/expoDriveRuntime';
import { ExpoGoogleDriveBackupService } from './backup/googleDrive/ExpoGoogleDriveBackupService';
import type { GoogleDriveBackupService } from './backup/googleDrive/GoogleDriveBackupService';
import { CloudBackupService } from './cloudBackup/CloudBackupService';
import type { CloudBackupApi } from './cloudBackup/CloudBackupApi';
import { RestCloudBackupApi } from './cloudBackup/RestCloudBackupApi';
import type { CloudBackupSettingsRepository } from './cloudBackup/CloudBackupSettingsRepository';
import { SqliteCloudBackupSettingsRepository } from './cloudBackup/SqliteCloudBackupSettingsRepository';
import type { BackupEncryptionService } from './cloudBackup/encryption/BackupEncryptionService';
import { ExpoBackupEncryptionService } from './cloudBackup/encryption/ExpoBackupEncryptionService';
import type { UserIdentityRepository } from './identity/UserIdentityRepository';
import { SqliteUserIdentityRepository } from './identity/SqliteUserIdentityRepository';
import { IdentityService } from './identity/IdentityService';
import { AccountService } from './account/AccountService';
import type { AuthService } from './auth/AuthService';
import { GoogleAuthService } from './auth/GoogleAuthService';
import type { CloudUpgradeService } from './subscription/CloudUpgradeService';
import { PlaceholderCloudUpgradeService } from './subscription/PlaceholderCloudUpgradeService';
import type { ConnectivityService } from './subscription/ConnectivityService';
import { EntitlementService } from './subscription/EntitlementService';
import { ExpoConnectivityService } from './subscription/ExpoConnectivityService';
import { ExpoSecureStoreCacheSigner } from './subscription/ExpoSecureStoreCacheSigner';
import { InvoiceUsageTracker } from './subscription/InvoiceUsageTracker';
import { ReactNativePurchasesAdapter } from './subscription/ReactNativePurchasesAdapter';
import type { RevenueCatAdapter } from './subscription/RevenueCatAdapter';
import { resolveRevenueCatConfig } from './subscription/revenueCatConfig';
import { SignedSubscriptionCacheRepository } from './subscription/SignedSubscriptionCacheRepository';
import { SqliteRawSubscriptionCacheStore } from './subscription/SqliteRawSubscriptionCacheStore';
import { SubscriptionCache } from './subscription/SubscriptionCache';
import { SubscriptionService } from './subscription/SubscriptionService';

/**
 * Composition root: the one place that knows which concrete repository/
 * service implementation is wired up at runtime. Screens and stores depend
 * only on the interfaces above.
 *
 * Every repository that writes business data is handed out wrapped in its
 * read-only guard (`data/guard/businessWriteGuards.ts`), so nothing can write
 * while the data is read-only after Sign Out, even code that skips the stores.
 *
 * Tests / Storybook-style previews should not import this module — they
 * should construct an `InMemoryBusinessCardRepository` directly and inject
 * it, exactly like the frontend-first mock phase did.
 */
let businessCardRepository: BusinessCardRepository | null = null;
let businessRepository: BusinessRepository | null = null;
let itemRepository: ItemRepository | null = null;
let customerRepository: CustomerRepository | null = null;
let customerActivityRepository: CustomerActivityRepository | null = null;
let dashboardRepository: DashboardRepository | null = null;
let invoiceRepository: InvoiceRepository | null = null;
let paymentRepository: PaymentRepository | null = null;
let paymentMethodRepository: PaymentMethodRepository | null = null;
let paymentTotalsRepository: PaymentTotalsRepository | null = null;
let shareLinkService: ShareLinkService | null = null;
let pdfService: PdfService | null = null;
let securityRepository: SecurityRepository | null = null;
let onboardingRepository: OnboardingRepository | null = null;
let reviewService: ReviewService | null = null;
let themeRepository: ThemeRepository | null = null;
let biometricService: BiometricService | null = null;
let pinService: PinService | null = null;
let backupRepository: BackupRepository | null = null;
let backupLogRepository: BackupLogRepository | null = null;
let backupSettingsRepository: BackupSettingsRepository | null = null;
let googleDriveBackupService: GoogleDriveBackupService | null = null;
let backupService: BackupService | null = null;
let backupAssetStore: BackupAssetStore | null = null;
let localBackupFileStore: LocalBackupFileStore | null = null;
let backupFileExchange: BackupFileExchange | null = null;
let backupPayloadService: BackupPayloadService | null = null;
let localBackupService: LocalBackupService | null = null;
let backupRestoreService: BackupRestoreService | null = null;
let backupStateRepository: BackupStateRepository | null = null;
let backupOperationLock: BackupOperationLock | null = null;
let autoBackupScheduler: AutoBackupScheduler | null = null;
let cloudBackupSettingsRepository: CloudBackupSettingsRepository | null = null;
let cloudBackupApi: CloudBackupApi | null = null;
let backupEncryptionService: BackupEncryptionService | null = null;
let cloudBackupService: CloudBackupService | null = null;
let cloudUpgradeService: CloudUpgradeService | null = null;
let revenueCatAdapter: RevenueCatAdapter | null = null;
let connectivityService: ConnectivityService | null = null;
let subscriptionCache: SubscriptionCache | null = null;
let subscriptionService: SubscriptionService | null = null;
let invoiceUsageTracker: InvoiceUsageTracker | null = null;
let entitlementService: EntitlementService | null = null;
let userIdentityRepository: UserIdentityRepository | null = null;
let identityService: IdentityService | null = null;
let authService: AuthService | null = null;
let accountService: AccountService | null = null;

export function getBusinessCardRepository(): BusinessCardRepository {
  if (!businessCardRepository) {
    businessCardRepository = guardBusinessCardRepository(new SqliteBusinessCardRepository(), assertBusinessWritable);
  }
  return businessCardRepository;
}

export function getBusinessRepository(): BusinessRepository {
  if (!businessRepository) {
    businessRepository = guardBusinessRepository(new SqliteBusinessRepository(), assertBusinessWritable);
  }
  return businessRepository;
}

export function getItemRepository(): ItemRepository {
  if (!itemRepository) {
    itemRepository = guardItemRepository(new SqliteItemRepository(), assertBusinessWritable);
  }
  return itemRepository;
}

export function getCustomerRepository(): CustomerRepository {
  if (!customerRepository) {
    customerRepository = guardCustomerRepository(new SqliteCustomerRepository(), assertBusinessWritable);
  }
  return customerRepository;
}

export function getInvoiceRepository(): InvoiceRepository {
  if (!invoiceRepository) {
    invoiceRepository = guardInvoiceRepository(new SqliteInvoiceRepository(), assertBusinessWritable);
  }
  return invoiceRepository;
}

export function getPaymentRepository(): PaymentRepository {
  if (!paymentRepository) {
    paymentRepository = guardPaymentRepository(new SqlitePaymentRepository(), assertBusinessWritable);
  }
  return paymentRepository;
}

/** How clients can pay: bank, wallet, PayPal, payment link (`domain/paymentMethod`). */
export function getPaymentMethodRepository(): PaymentMethodRepository {
  if (!paymentMethodRepository) {
    paymentMethodRepository = guardPaymentMethodRepository(new SqlitePaymentMethodRepository(), assertBusinessWritable);
  }
  return paymentMethodRepository;
}

/**
 * See the doc comment on `PaymentTotalsRepository` — Phase 7 replaces
 * `ZeroPaymentTotalsRepository` with the real, payment-backed implementation
 * its doc comment predicted.
 */
export function getPaymentTotalsRepository(): PaymentTotalsRepository {
  if (!paymentTotalsRepository) {
    paymentTotalsRepository = new PaymentBackedPaymentTotalsRepository(getPaymentRepository());
  }
  return paymentTotalsRepository;
}

/**
 * See the doc comment on `CustomerActivityRepository`. Phase 6 replaced
 * `NullCustomerActivityRepository` with the real, invoice-backed
 * implementation predicted in Phase 5; Phase 7 threads real payments into
 * that same implementation (both the totals and the individual payment
 * rows) instead of introducing a second one.
 */
export function getCustomerActivityRepository(): CustomerActivityRepository {
  if (!customerActivityRepository) {
    customerActivityRepository = new InvoiceBackedCustomerActivityRepository(
      getInvoiceRepository(),
      getPaymentTotalsRepository(),
      getPaymentRepository(),
    );
  }
  return customerActivityRepository;
}

/**
 * See the doc comment on `SqliteDashboardRepository` for why the Dashboard
 * gets its own repository instead of reusing `InvoiceRepository`/
 * `PaymentTotalsRepository` — its aggregate SQL queries are the "optimize
 * queries so the dashboard remains fast with many invoices" half of Phase 8.
 */
export function getDashboardRepository(): DashboardRepository {
  if (!dashboardRepository) {
    dashboardRepository = new SqliteDashboardRepository();
  }
  return dashboardRepository;
}

export function getShareLinkService(): ShareLinkService {
  if (!shareLinkService) {
    shareLinkService = new LocalShareLinkService();
  }
  return shareLinkService;
}

/** See the doc comment on `PdfService` (Phase 9 — PDF and Sharing). */
export function getPdfService(): PdfService {
  if (!pdfService) {
    // Web: expo-print's printToFileAsync is window.print() for the app page and freezes the tab (H-03).
    pdfService = Platform.OS === 'web' ? new WebPdfService() : new ExpoPdfService();
  }
  return pdfService;
}

/** See the doc comment on `SecurityRepository` (Phase 10 — Settings). */
export function getOnboardingRepository(): OnboardingRepository {
  if (!onboardingRepository) {
    onboardingRepository = new SqliteOnboardingRepository();
  }
  return onboardingRepository;
}

export function getThemeRepository(): ThemeRepository {
  if (!themeRepository) {
    themeRepository = new SqliteThemeRepository();
  }
  return themeRepository;
}

export function getReviewService(): ReviewService {
  if (!reviewService) {
    reviewService = new ReviewService({
      repository: new SqliteReviewRepository(),
      storeReview: expoStoreReviewClient,
      storeUrls: getPlayStoreUrls(Constants.expoConfig?.android?.package, getReferralLinks().playStoreUrl),
      linking: Linking,
    });
  }
  return reviewService;
}

export function getSecurityRepository(): SecurityRepository {
  if (!securityRepository) {
    securityRepository = new SqliteSecurityRepository();
  }
  return securityRepository;
}

/** The 4-digit Metriqo PIN for App Lock. */
export function getPinService(): PinService {
  if (!pinService) {
    pinService = new PinService(new SqliteAppPinRepository(), {
      createSalt: () => Crypto.randomUUID(),
      hash: (input) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input),
    });
  }
  return pinService;
}

/** See the doc comment on `BiometricService` (Phase 10 — Settings). */
export function getBiometricService(): BiometricService {
  if (!biometricService) {
    biometricService = new ExpoBiometricService();
  }
  return biometricService;
}

/** See the doc comment on `BackupRepository` (Phase 11 — Google Drive Backup). */
export function getBackupRepository(): BackupRepository {
  if (!backupRepository) {
    backupRepository = guardBackupRepository(new SqliteBackupRepository(), assertBusinessWritable);
  }
  return backupRepository;
}

/** See the doc comment on `BackupLogRepository`. */
export function getBackupLogRepository(): BackupLogRepository {
  if (!backupLogRepository) {
    backupLogRepository = new SqliteBackupLogRepository();
  }
  return backupLogRepository;
}

/** See the doc comment on `BackupSettingsRepository`. */
export function getBackupSettingsRepository(): BackupSettingsRepository {
  if (!backupSettingsRepository) {
    backupSettingsRepository = new SqliteBackupSettingsRepository();
  }
  return backupSettingsRepository;
}

/** See the doc comment on `GoogleDriveBackupService`. */
export function getGoogleDriveBackupService(): GoogleDriveBackupService {
  if (!googleDriveBackupService) {
    googleDriveBackupService = new ExpoGoogleDriveBackupService(createExpoDriveRuntime());
  }
  return googleDriveBackupService;
}

export function getBackupAssetStore(): BackupAssetStore {
  if (!backupAssetStore) {
    backupAssetStore = new ExpoBackupAssetStore();
  }
  return backupAssetStore;
}

export function getLocalBackupFileStore(): LocalBackupFileStore {
  if (!localBackupFileStore) {
    localBackupFileStore = new ExpoLocalBackupFileStore();
  }
  return localBackupFileStore;
}

export function getBackupFileExchange(): BackupFileExchange {
  if (!backupFileExchange) {
    backupFileExchange = new ExpoBackupFileExchange();
  }
  return backupFileExchange;
}

/** See the doc comment on `BackupPayloadService` — the one backup format every destination shares. */
export function getBackupPayloadService(): BackupPayloadService {
  if (!backupPayloadService) {
    backupPayloadService = new BackupPayloadService(
      getBackupRepository(),
      getBackupAssetStore(),
      Constants.expoConfig?.version ?? '1.0.0',
      Date.now,
      expoContentHasher,
    );
  }
  return backupPayloadService;
}

/** See the doc comment on `BackupStateRepository` — the persistent "what changed since the last Drive backup" row. */
export function getBackupStateRepository(): BackupStateRepository {
  if (!backupStateRepository) {
    backupStateRepository = new SqliteBackupStateRepository();
  }
  return backupStateRepository;
}

/** The one lock shared by every backup, export and restore — see `BackupOperationLock`. */
export function getBackupOperationLock(): BackupOperationLock {
  if (!backupOperationLock) {
    backupOperationLock = new BackupOperationLock();
  }
  return backupOperationLock;
}

/** See the doc comment on `AutoBackupScheduler` — when automatic Google Drive backups run. */
export function getAutoBackupScheduler(): AutoBackupScheduler {
  if (!autoBackupScheduler) {
    autoBackupScheduler = new AutoBackupScheduler({
      backupService: getBackupService(),
      stateRepository: getBackupStateRepository(),
      settingsRepository: getBackupSettingsRepository(),
      driveService: getGoogleDriveBackupService(),
      connectivity: getConnectivityService(),
      lock: getBackupOperationLock(),
    });
  }
  return autoBackupScheduler;
}

/** See the doc comment on `BackupService` — Google Drive backups. */
export function getBackupService(): BackupService {
  if (!backupService) {
    backupService = new BackupService(
      getBackupPayloadService(),
      getBackupLogRepository(),
      getBackupSettingsRepository(),
      getGoogleDriveBackupService(),
      getBackupStateRepository(),
      getBackupOperationLock(),
    );
  }
  return backupService;
}

/** See the doc comment on `LocalBackupService` — exports and safety backups in app storage. */
export function getLocalBackupService(): LocalBackupService {
  if (!localBackupService) {
    localBackupService = new LocalBackupService(
      getBackupPayloadService(),
      getLocalBackupFileStore(),
      getBackupLogRepository(),
      getBackupOperationLock(),
    );
  }
  return localBackupService;
}

/** See the doc comment on `BackupRestoreService` — the one restore flow for every backup source. */
export function getBackupRestoreService(): BackupRestoreService {
  if (!backupRestoreService) {
    backupRestoreService = new BackupRestoreService(
      getBackupPayloadService(),
      getLocalBackupService(),
      getBackupService(),
      getBackupFileExchange(),
      getBackupLogRepository(),
      getBackupOperationLock(),
    );
  }
  return backupRestoreService;
}

/** See the doc comment on `CloudBackupSettingsRepository` (Phase 12 — Optional Cloud Backup). */
export function getCloudBackupSettingsRepository(): CloudBackupSettingsRepository {
  if (!cloudBackupSettingsRepository) {
    cloudBackupSettingsRepository = new SqliteCloudBackupSettingsRepository();
  }
  return cloudBackupSettingsRepository;
}

/** See the doc comment on `CloudBackupApi`. */
export function getCloudBackupApi(): CloudBackupApi {
  if (!cloudBackupApi) {
    cloudBackupApi = new RestCloudBackupApi();
  }
  return cloudBackupApi;
}

/** See the doc comment on `BackupEncryptionService`. */
export function getBackupEncryptionService(): BackupEncryptionService {
  if (!backupEncryptionService) {
    backupEncryptionService = new ExpoBackupEncryptionService();
  }
  return backupEncryptionService;
}

/**
 * See the doc comment on `CloudBackupService` — the composition root for
 * every dependency Phase 12's store/screens need. Deliberately reuses
 * `getBackupPayloadService()`/`getBackupLogRepository()` (Phase 11) instead of
 * constructing cloud-specific equivalents — see `CloudBackupService`'s doc
 * comment for why.
 */
export function getCloudBackupService(): CloudBackupService {
  if (!cloudBackupService) {
    cloudBackupService = new CloudBackupService(
      getBackupPayloadService(),
      getBackupLogRepository(),
      getCloudBackupSettingsRepository(),
      getCloudBackupApi(),
      getBackupEncryptionService(),
    );
  }
  return cloudBackupService;
}

/** See the doc comment on `CloudUpgradeService`. */
export function getCloudUpgradeService(): CloudUpgradeService {
  if (!cloudUpgradeService) {
    cloudUpgradeService = new PlaceholderCloudUpgradeService();
  }
  return cloudUpgradeService;
}

/**
 * See the doc comment on `RevenueCatAdapter`, and `resolveRevenueCatConfig`
 * for the key rules. RevenueCat **public** SDK keys come from environment
 * variables (`.env` for `expo start`, EAS build-profile env for cloud
 * builds):
 *
 *  - `EXPO_PUBLIC_REVENUECAT_TEST_STORE_API_KEY` (`test_…`) — read ONLY when
 *    `__DEV__`. In a release bundle `__DEV__` is the literal `false`, so the
 *    minifier drops this branch and no Test Store key can reach production.
 *  - `EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY` (`goog_…`) — release builds.
 *
 * Expo inlines `EXPO_PUBLIC_*` variables at bundle time, so these must stay
 * literal `process.env.EXPO_PUBLIC_…` member accesses. No key = the app runs
 * on its cached/Free state and never crashes.
 */
export function getRevenueCatAdapter(): RevenueCatAdapter {
  if (!revenueCatAdapter) {
    revenueCatAdapter = new ReactNativePurchasesAdapter(
      resolveRevenueCatConfig({
        isDev: __DEV__,
        platform: Platform.OS,
        testStoreKey: __DEV__ ? process.env.EXPO_PUBLIC_REVENUECAT_TEST_STORE_API_KEY : undefined,
        googlePlayKey: process.env.EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY,
      }),
    );
  }
  return revenueCatAdapter;
}

/** See the doc comment on `ConnectivityService`. */
export function getConnectivityService(): ConnectivityService {
  if (!connectivityService) {
    connectivityService = new ExpoConnectivityService();
  }
  return connectivityService;
}

/** The signed, serialized offline cache of the normalized subscription — see `SubscriptionCache`. */
export function getSubscriptionCache(): SubscriptionCache {
  if (!subscriptionCache) {
    subscriptionCache = new SubscriptionCache(
      new SignedSubscriptionCacheRepository(new SqliteRawSubscriptionCacheStore(), new ExpoSecureStoreCacheSigner()),
    );
  }
  return subscriptionCache;
}

/** See the doc comment on `SubscriptionService` — RevenueCat is the authority, SQLite only a cache. */
export function getSubscriptionService(): SubscriptionService {
  if (!subscriptionService) {
    subscriptionService = new SubscriptionService(
      getRevenueCatAdapter(),
      getSubscriptionCache(),
      getConnectivityService(),
    );
  }
  return subscriptionService;
}

/** See the doc comment on `InvoiceUsageTracker`. */
export function getInvoiceUsageTracker(): InvoiceUsageTracker {
  if (!invoiceUsageTracker) {
    invoiceUsageTracker = new InvoiceUsageTracker(getInvoiceRepository(), getSubscriptionCache());
  }
  return invoiceUsageTracker;
}

/** See the doc comment on `EntitlementService` — the single place that answers "is the user allowed to…?". Also the `InvoiceCreationGate` `invoiceStore` uses. */
export function getEntitlementService(): EntitlementService {
  if (!entitlementService) {
    entitlementService = new EntitlementService(getSubscriptionService(), getInvoiceUsageTracker());
  }
  return entitlementService;
}

/** See the doc comment on `UserIdentityRepository`. */
export function getUserIdentityRepository(): UserIdentityRepository {
  if (!userIdentityRepository) {
    userIdentityRepository = new SqliteUserIdentityRepository();
  }
  return userIdentityRepository;
}

/** See the doc comment on `IdentityService` — the guest identity every install gets without a sign-in prompt. */
export function getIdentityService(): IdentityService {
  if (!identityService) {
    identityService = new IdentityService(
      getUserIdentityRepository(),
      () => Crypto.randomUUID(),
      Date.now,
      (input) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input, { encoding: Crypto.CryptoEncoding.HEX }),
    );
  }
  return identityService;
}

/**
 * Native Google Sign-In. The OAuth **Web** client ID is public (it is not a
 * secret) and comes from `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` — a literal
 * `process.env.EXPO_PUBLIC_…` access so Expo inlines it at bundle time. No
 * client ID = sign-in reports "not available" and the app keeps working as a guest.
 */
export function getAuthService(): AuthService {
  if (!authService) {
    authService = new GoogleAuthService({
      webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
      iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
    });
  }
  return authService;
}

/** See the doc comment on `AccountService` — sign-in/sign-out, never business data. */
export function getAccountService(): AccountService {
  if (!accountService) {
    accountService = new AccountService(getAuthService(), getIdentityService(), getSubscriptionService());
  }
  return accountService;
}

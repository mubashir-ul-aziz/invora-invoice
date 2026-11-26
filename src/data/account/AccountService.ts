import { differentAccountMessage, isAccountSwitch, isSignedIn } from '@/domain/identity/accountAccess';
import type { UserIdentity } from '@/domain/identity/types';
import { isPaidPlan } from '@/domain/subscription/plans';
import type { SubscriptionSnapshot } from '@/domain/subscription/types';

import type { AuthService } from '../auth/AuthService';
import { AccountOwnershipError, type IdentityService } from '../identity/IdentityService';
import type { ClearIdentityOutcome, IdentifyOutcome } from '../subscription/SubscriptionService';

/** The slice of `SubscriptionService` account changes need — RevenueCat identity only, never purchases. */
export interface SubscriptionIdentityPort {
  identifyUser(appUserId: string): Promise<IdentifyOutcome>;
  clearIdentity(): Promise<ClearIdentityOutcome>;
  getSnapshot(): SubscriptionSnapshot;
}

export type AccountSignInOutcome =
  | {
      status: 'signed_in';
      identity: UserIdentity;
      /** How linking the account to RevenueCat went. `network_error` is retried automatically when the connection returns. */
      subscription: IdentifyOutcome['status'];
      /**
       * A paid plan was active before sign-in and the account has none: the
       * subscription belongs to the previous (pre-sign-in) RevenueCat ID.
       * Restore Purchases moves it to this account.
       */
      previousPlanNotCarried: boolean;
    }
  | { status: 'already_signed_in'; identity: UserIdentity }
  | { status: 'cancelled' }
  /**
   * A Google account other than the owner of this device's data signed in
   * to Google. Refused: nothing was linked, RevenueCat was not called, and
   * the read-only lock (if any) stays. `ownerEmailHint` is the owner's masked email, when known.
   */
  | { status: 'different_account'; ownerEmailHint: string | null }
  | { status: 'failed'; message: string; detail?: string };

export type AccountSignOutOutcome =
  | { status: 'signed_out'; identity: UserIdentity }
  | { status: 'not_signed_in' }
  /** RevenueCat couldn't be told about the sign-out (offline). Still signed in, nothing changed. */
  | { status: 'network_error' }
  | { status: 'failed'; message: string };

/** Whether a purchase may start. Anything but `ready` means no purchase was started. */
export type PurchaseAccountGate =
  | { status: 'ready' }
  | { status: 'sign_in_cancelled' }
  | { status: 'sign_in_failed'; message: string }
  | { status: 'network_error' }
  | { status: 'identity_failed'; message: string };

/**
 * Account state and the sign-in / sign-out flows. Combines:
 *  - `AuthService` — Google authentication (native account chooser);
 *  - `IdentityService` — the device's identity row and the stable RevenueCat App User ID;
 *  - `SubscriptionService` (identity port only) — `identifyUser` / `clearIdentity`.
 *
 * It deliberately has NO access to any business repository: signing in or
 * out can't create, change, restore or delete invoices, customers, items,
 * payments, the business profile, invoice numbering or backups.
 *
 * Account isolation: the first Google account that signs in owns this
 * device's business data (`dataOwnerSub`). Any other account is refused at
 * sign-in, before anything is written or sent to RevenueCat, so it can never
 * read or change the owner's data. The owner can always sign back in.
 * "Read-only after sign-out" is enforced elsewhere (`businessWriteGuard`),
 * from the identity row this service maintains.
 *
 * A Google sign-in never implies a paid plan: the plan always comes from
 * RevenueCat for the derived App User ID.
 */
export class AccountService {
  constructor(
    private readonly auth: AuthService,
    private readonly identity: IdentityService,
    private readonly subscription: SubscriptionIdentityPort,
  ) {}

  getIdentity(): Promise<UserIdentity> {
    return this.identity.getOrCreateLocalUserId();
  }

  isSignInAvailable(): boolean {
    return this.auth.isAvailable();
  }

  /**
   * The signed-in account's RevenueCat App User ID, quoted in support emails
   * (such as an account deletion request) so support can find the
   * subscription. Null for a guest or when it can't be derived. Read-only.
   */
  async getSupportAccountReference(): Promise<string | null> {
    try {
      return await this.identity.getRevenueCatAppUserId(await this.identity.getOrCreateLocalUserId());
    } catch {
      return null;
    }
  }

  async signIn(): Promise<AccountSignInOutcome> {
    const before = await this.identity.getOrCreateLocalUserId();
    if (isSignedIn(before)) {
      return { status: 'already_signed_in', identity: before };
    }

    const result = await this.auth.signIn();
    if (result.status === 'cancelled') {
      return { status: 'cancelled' };
    }
    if (result.status === 'failed') {
      return { status: 'failed', message: result.message, detail: result.detail };
    }
    const { profile } = result;

    if (isAccountSwitch(before, profile.sub)) {
      // Close the Google session the other account just opened, so the chooser shows next time.
      await this.auth.signOut();
      return { status: 'different_account', ownerEmailHint: before.ownerEmailHint ?? null };
    }

    let appUserId: string;
    try {
      appUserId = await this.identity.appUserIdForSubject(profile.sub);
    } catch (error) {
      await this.auth.signOut();
      return { status: 'failed', message: error instanceof Error ? error.message : 'Sign-in could not be completed.' };
    }

    const planBefore = this.subscription.getSnapshot();
    const hadPaidPlan = planBefore.subscription.isActive && isPaidPlan(planBefore.subscription.plan);

    let identity: UserIdentity;
    try {
      identity = await this.identity.linkGoogleAccount(profile);
    } catch (error) {
      await this.auth.signOut();
      if (error instanceof AccountOwnershipError) {
        return { status: 'different_account', ownerEmailHint: before.ownerEmailHint ?? null };
      }
      throw error;
    }
    let subscription: IdentifyOutcome['status'];
    try {
      subscription = (await this.subscription.identifyUser(appUserId)).status;
    } catch {
      subscription = 'failed';
    }
    const after = this.subscription.getSnapshot();
    const previousPlanNotCarried =
      hadPaidPlan &&
      (subscription === 'identified' || subscription === 'already_identified') &&
      !(after.subscription.isActive && isPaidPlan(after.subscription.plan));

    return { status: 'signed_in', identity, subscription, previousPlanNotCarried };
  }

  /**
   * Sign Out. RevenueCat goes back to an anonymous ID first; only once it
   * confirms (or isn't in use in this build) is the local identity switched
   * to guest — so a paid plan can never linger on a signed-out device, and a
   * failed sign-out leaves everything exactly as it was. Business data is
   * never touched.
   */
  async signOut(): Promise<AccountSignOutOutcome> {
    const current = await this.identity.getOrCreateLocalUserId();
    if (!isSignedIn(current)) {
      return { status: 'not_signed_in' };
    }
    let cleared: ClearIdentityOutcome;
    try {
      cleared = await this.subscription.clearIdentity();
    } catch (error) {
      return { status: 'failed', message: error instanceof Error ? error.message : 'Could not sign out.' };
    }
    if (cleared.status === 'network_error') {
      return { status: 'network_error' };
    }
    if (cleared.status === 'failed') {
      return { status: 'failed', message: cleared.message };
    }
    // 'cleared', or 'unavailable' (no RevenueCat in this build — nothing to disconnect).
    const identity = await this.identity.unlinkGoogleAccount();
    await this.auth.signOut();
    return { status: 'signed_out', identity };
  }

  /**
   * Called before every purchase (plan cards and the RevenueCat paywall
   * alike). Signs the user in first when needed, then makes sure RevenueCat
   * is on the account's own App User ID — so the purchase can never land on
   * an anonymous or another account's ID.
   */
  async ensureReadyForPurchase(): Promise<PurchaseAccountGate> {
    let identity = await this.identity.getOrCreateLocalUserId();
    if (!isSignedIn(identity)) {
      const signIn = await this.signIn();
      if (signIn.status === 'cancelled') {
        return { status: 'sign_in_cancelled' };
      }
      if (signIn.status === 'different_account') {
        return { status: 'sign_in_failed', message: differentAccountMessage(signIn.ownerEmailHint) };
      }
      if (signIn.status === 'failed') {
        return { status: 'sign_in_failed', message: signIn.message };
      }
      identity = signIn.identity;
    }

    let appUserId: string | null;
    try {
      appUserId = await this.identity.getRevenueCatAppUserId(identity);
    } catch (error) {
      return { status: 'identity_failed', message: error instanceof Error ? error.message : 'Could not prepare your account.' };
    }
    if (!appUserId) {
      return { status: 'identity_failed', message: 'Could not prepare your account.' };
    }
    const outcome = await this.subscription.identifyUser(appUserId);
    switch (outcome.status) {
      case 'identified':
      case 'already_identified':
      // No RevenueCat in this build: the purchase itself reports "unavailable".
      case 'unavailable':
        return { status: 'ready' };
      case 'network_error':
        return { status: 'network_error' };
      case 'failed':
        return { status: 'identity_failed', message: outcome.message };
    }
  }
}

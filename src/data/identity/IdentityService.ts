import { isAccountSwitch, isSignedIn, maskEmail } from '@/domain/identity/accountAccess';
import { deriveRevenueCatAppUserId, type Sha256Hex } from '@/domain/identity/appUserId';
import type { GoogleProfile, UserIdentity } from '@/domain/identity/types';

import type { UserIdentityRepository } from './UserIdentityRepository';

/** A Google account other than the owner of this device's data tried to link. Nothing was written. */
export class AccountOwnershipError extends Error {
  constructor() {
    super("This phone's business data belongs to another Google account.");
    this.name = 'AccountOwnershipError';
  }
}

/**
 * Metriqo's account identity on this device: the guest identity every install
 * gets on first use (no sign-in prompt, per the "install → business setup →
 * create invoice" onboarding requirement), linking/unlinking a Google
 * account in place, and the stable RevenueCat App User ID of the signed-in
 * account.
 *
 * It only ever reads and writes the single `user_identity` row — never any
 * business table — so nothing here can touch invoices, customers, items,
 * payments or the business profile.
 *
 * `generateId` and `sha256Hex` are injected (rather than defaulted to
 * `expo-crypto`) so this class stays importable in Jest without a native
 * module; the real ones are wired in `data/container.ts`.
 */
export class IdentityService {
  /** Single-flight guard so two startup callers can't each create a different guest row. */
  private creating: Promise<UserIdentity> | null = null;

  constructor(
    private readonly repository: UserIdentityRepository,
    private readonly generateId: () => string,
    private readonly now: () => number = Date.now,
    private readonly sha256Hex: Sha256Hex | null = null,
  ) {}

  /** Idempotent: returns the existing identity if one was already created, otherwise creates a guest identity and persists it. */
  getOrCreateLocalUserId(): Promise<UserIdentity> {
    if (!this.creating) {
      this.creating = this.readOrCreate().finally(() => {
        this.creating = null;
      });
    }
    return this.creating;
  }

  private async readOrCreate(): Promise<UserIdentity> {
    const existing = await this.repository.read();
    if (existing) {
      return existing;
    }
    const timestamp = this.now();
    const identity: UserIdentity = {
      localUserId: this.generateId(),
      googleUserId: null,
      email: null,
      displayName: null,
      authProvider: 'local',
      accountType: 'guest',
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.repository.write(identity);
    return identity;
  }

  /**
   * Marks the Google account as signed in on this device. Updates the one
   * identity row in place — `localUserId` and `createdAt` never change.
   *
   * The first account linked here becomes the owner of this device's
   * business data. Linking any other account throws `AccountOwnershipError`
   * without writing anything. `AccountService` refuses it earlier, and this
   * is the backstop so no caller can hand the data to another account.
   */
  async linkGoogleAccount(profile: GoogleProfile): Promise<UserIdentity> {
    const current = await this.getOrCreateLocalUserId();
    if (isAccountSwitch(current, profile.sub)) {
      throw new AccountOwnershipError();
    }
    const next: UserIdentity = {
      ...current,
      googleUserId: profile.sub,
      email: profile.email,
      displayName: profile.name,
      ownerEmailHint: maskEmail(profile.email) ?? current.ownerEmailHint ?? null,
      authProvider: 'google',
      accountType: 'registered',
      updatedAt: this.now(),
    };
    await this.repository.write(next);
    return next;
  }

  /**
   * Sign Out: back to guest. The profile details are cleared, but
   * `googleUserId` and `ownerEmailHint` are kept: they mark the account that
   * owns this device's data. See `UserIdentity`'s doc comment,
   * `isBusinessReadOnly` and `isAccountSwitch`.
   */
  async unlinkGoogleAccount(): Promise<UserIdentity> {
    const current = await this.getOrCreateLocalUserId();
    const next: UserIdentity = {
      ...current,
      email: null,
      displayName: null,
      authProvider: 'local',
      accountType: 'guest',
      updatedAt: this.now(),
    };
    await this.repository.write(next);
    return next;
  }

  /**
   * The RevenueCat App User ID for `identity`, or null for a guest — a guest
   * is never logged in to RevenueCat (the SDK keeps its own anonymous ID).
   */
  async getRevenueCatAppUserId(identity: UserIdentity | null): Promise<string | null> {
    if (!isSignedIn(identity) || !identity?.googleUserId) {
      return null;
    }
    return this.appUserIdForSubject(identity.googleUserId);
  }

  /** See `deriveRevenueCatAppUserId` — the same Google account always gives the same ID. */
  async appUserIdForSubject(googleSub: string): Promise<string> {
    if (!this.sha256Hex) {
      throw new Error('IdentityService was created without a SHA-256 implementation.');
    }
    return deriveRevenueCatAppUserId(googleSub, this.sha256Hex);
  }
}

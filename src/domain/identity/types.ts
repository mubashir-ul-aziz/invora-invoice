/** How this identity's current credentials were established. */
export type AuthProvider = 'local' | 'google';

/**
 * `registered` = a Google account is signed in on this device right now.
 * `guest` = nobody is signed in. A guest whose `googleUserId` is set used to
 * be signed in here and signed out (see `accountAccess.ts`).
 */
export type AccountType = 'guest' | 'registered';

/**
 * Metriqo's own account identity for this device — exactly one row per
 * install (`user_identity`, id `'default'`). A guest becomes `registered` in
 * place (same `localUserId`) when they sign in with Google, never by creating
 * a second row.
 *
 * - `localUserId`: a per-install UUID. NOT used as the RevenueCat App User ID
 *   (that is derived from the Google `sub`, see `appUserId.ts`), so losing it
 *   on uninstall loses nothing.
 * - `googleUserId`: the Google OpenID `sub` of the account currently signed
 *   in or, after Sign Out, of the account that was last signed in on this
 *   device. Kept after Sign Out on purpose: it is what makes the existing
 *   business data read-only until someone signs in again, and it marks the
 *   account that owns this device's data: a *different* Google account is
 *   refused at sign-in (`isAccountSwitch`), so it never changes once set.
 * - `email` / `displayName`: shown in the profile menu while signed in only;
 *   cleared on Sign Out. Never sent to RevenueCat.
 * - `ownerEmailHint`: the masked email (`a••••@gmail.com`) of the account
 *   that owns this device's data (see `dataOwnerSub`). Kept after Sign Out so
 *   the app can tell a different account which account to sign in with.
 *   Optional: installs that signed in before it existed have none.
 */
export interface UserIdentity {
  localUserId: string;
  googleUserId: string | null;
  email: string | null;
  displayName: string | null;
  ownerEmailHint?: string | null;
  authProvider: AuthProvider;
  accountType: AccountType;
  createdAt: number;
  updatedAt: number;
}

/** What a successful Google Sign-In tells Metriqo about the account. Tokens are never part of it. */
export interface GoogleProfile {
  /** Google's stable OpenID subject identifier. */
  sub: string;
  email: string | null;
  name: string | null;
  photoUrl: string | null;
}

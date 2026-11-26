import type { UserIdentity } from './types';

/** A Google account is signed in on this device. */
export function isSignedIn(identity: UserIdentity | null): boolean {
  return !!identity && identity.accountType === 'registered' && identity.authProvider === 'google' && !!identity.googleUserId;
}

/**
 * Business data is read-only when an account has been used on this device
 * and nobody is signed in now. A guest who never signed in keeps the normal
 * guest/Free experience — this is separate from the Free plan's invoice
 * limits, which keep applying on their own.
 */
export function isBusinessReadOnly(identity: UserIdentity | null): boolean {
  return !!identity && !isSignedIn(identity) && !!identity.googleUserId;
}

/**
 * The Google `sub` of the account that owns this device's business data, or
 * null while the data is unclaimed (a guest who never signed in).
 *
 * Account isolation: business data lives in one on-device SQLite database
 * with no per-account column, so it can't be split between Google accounts.
 * Instead the first Google account that signs in on this device owns that
 * data for good. Sign Out keeps the owner (`googleUserId` is never cleared),
 * and only the owner can sign in again. See `isAccountSwitch`.
 */
export function dataOwnerSub(identity: UserIdentity | null): string | null {
  return identity?.googleUserId ?? null;
}

/**
 * Signing in with `sub` would hand this device's data to a Google account
 * other than its owner. Such a sign-in is refused (`AccountService.signIn`
 * returns `different_account`) — never confirmed, never linked.
 */
export function isAccountSwitch(identity: UserIdentity | null, sub: string): boolean {
  const owner = dataOwnerSub(identity);
  return !!owner && owner !== sub;
}

/**
 * A partly hidden email (`a••••@gmail.com`) that tells the user which account
 * owns this device's data without showing the full address. Null for
 * anything that doesn't look like an email.
 */
export function maskEmail(email: string | null | undefined): string | null {
  const trimmed = email?.trim();
  if (!trimmed) {
    return null;
  }
  const at = trimmed.lastIndexOf('@');
  if (at < 1 || at === trimmed.length - 1) {
    return null;
  }
  return `${trimmed[0]}••••${trimmed.slice(at)}`;
}

/** Shown when a Google account other than the data owner tries to sign in. */
export function differentAccountMessage(ownerEmailHint: string | null | undefined): string {
  const owner = ownerEmailHint ? `the Google account ${ownerEmailHint}` : 'another Google account';
  return (
    `The business data on this phone belongs to ${owner}. To keep each account's invoices and customers private, ` +
    'only that account can sign in on this phone. Nothing was changed.'
  );
}

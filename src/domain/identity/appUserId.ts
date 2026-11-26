/**
 * The RevenueCat App User ID of a signed-in Google account.
 *
 *   appUserId = lowercase hex SHA-256( "metriqo-rc-v1:" + googleSub )
 *
 * - Built from Google's OpenID `sub` — the account's stable, never-reused
 *   identifier — and never from the email address, which a user can change.
 * - Deterministic: the same Google account gives the same ID on every
 *   install and every device, so `Purchases.logIn()` finds the same
 *   RevenueCat customer after a reinstall or on a new phone.
 * - Hashed, so the ID is not guessable from anything public and Google's raw
 *   identifier never reaches RevenueCat.
 *
 * THIS FORMULA MUST NEVER CHANGE once a build using it has shipped: changing
 * the prefix or the hash would move every subscriber to an empty RevenueCat
 * customer. A future backend can keep accepting this exact value as the
 * account's external ID.
 */
export const APP_USER_ID_NAMESPACE = 'metriqo-rc-v1:';

/** Length of a hex SHA-256 digest. */
const SHA256_HEX_LENGTH = 64;

/** Computes the lowercase hex SHA-256 of a UTF-8 string. Injected so the domain stays free of native modules. */
export type Sha256Hex = (input: string) => Promise<string>;

export class InvalidGoogleSubjectError extends Error {
  constructor() {
    super('The Google account did not return a usable account identifier.');
    this.name = 'InvalidGoogleSubjectError';
  }
}

/** Google documents `sub` as up to 255 ASCII characters, unique and never reused. In practice it's a long decimal string. */
export function isValidGoogleSubject(sub: unknown): sub is string {
  return typeof sub === 'string' && sub.length > 0 && sub.length <= 255 && sub.trim() === sub && /^[\x21-\x7e]+$/.test(sub);
}

/** The exact string that is hashed. Exported for tests and for a future backend that must reproduce the ID. */
export function appUserIdInput(googleSub: string): string {
  if (!isValidGoogleSubject(googleSub)) {
    throw new InvalidGoogleSubjectError();
  }
  return `${APP_USER_ID_NAMESPACE}${googleSub}`;
}

export async function deriveRevenueCatAppUserId(googleSub: string, sha256Hex: Sha256Hex): Promise<string> {
  const digest = (await sha256Hex(appUserIdInput(googleSub))).toLowerCase();
  if (digest.length !== SHA256_HEX_LENGTH || !/^[0-9a-f]+$/.test(digest)) {
    throw new Error('Could not derive the subscription account ID.');
  }
  return digest;
}

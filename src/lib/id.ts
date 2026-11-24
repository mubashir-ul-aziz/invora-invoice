import * as Crypto from 'expo-crypto';

/**
 * Local, dependency-free id/slug generator. Good enough for single-device
 * primary keys and share-link slugs; not a cryptographic UUID. If/when
 * records need to be globally unique across devices (e.g. a synced backend),
 * swap this for a real UUID at the repository boundary — nothing above it
 * needs to change.
 */
export function generateLocalId(prefix = ''): string {
  const random = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}${time}${random}`;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A version-4 UUID from the platform's cryptographic random source: `expo-crypto` on Android/iOS (the same source
 * as the install identity, see `container.ts`), else the standard Web Crypto `crypto.randomUUID()` (web, Node).
 * Never `Math.random`.
 */
export function randomUuid(): string {
  const fromExpo = safeCall(() => Crypto.randomUUID());
  if (isUuid(fromExpo)) {
    return fromExpo;
  }
  const webCrypto = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  const fromWeb = safeCall(() => webCrypto?.randomUUID?.());
  if (isUuid(fromWeb)) {
    return fromWeb;
  }
  throw new Error('No cryptographic UUID source is available on this device.');
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function safeCall<T>(fn: () => T): T | undefined {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

/**
 * The 6-digit business code (e.g. `"483920"`) derived from a UUID: its last 12 hex digits (48 bits, all random in a
 * version-4 UUID) mapped onto 100000–999999. Always exactly 6 digits, never leading-zero-stripped (it's a string).
 * Deterministic, so the same UUID always gives the same code.
 */
export function businessCodeFromUuid(uuid: string): string {
  if (!isUuid(uuid)) {
    throw new Error('businessCodeFromUuid needs a UUID.');
  }
  const randomBits = parseInt(uuid.replace(/-/g, '').slice(-12), 16);
  return String(100000 + (randomBits % 900000));
}

/**
 * Generates a business's 6-digit business code (its "Business ID"). It was the middle part of older invoice numbers
 * (`INV-483920-1`); new invoice numbers are `prefix + sequence` (`INV-01`) without it.
 *
 * UUID-based: derived from a cryptographically random version-4 UUID (`randomUuid`), replacing the earlier
 * `Math.random()` number. The format is unchanged, so existing invoice numbers, invoice-number previews, backups and
 * every business that already has a code are unaffected.
 *
 * Assigned once, when the business row is first created or (for a row that predates the column) first read, and never
 * regenerated: every repository write keeps the stored code (`SqliteBusinessRepository`'s `fillBusinessCodeOnly`;
 * `InMemoryBusinessRepository` keeps `row.businessCode`). A backup restores the code with the rest of the business row.
 */
export function generateBusinessCode(uuid: () => string = randomUuid): string {
  return businessCodeFromUuid(uuid());
}

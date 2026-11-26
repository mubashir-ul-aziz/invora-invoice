/**
 * Read-only mode for business data after Sign Out.
 *
 * When an account has been used on this device and nobody is signed in now
 * (`isBusinessReadOnly`), existing invoices, customers, items, payments and
 * the business profile stay fully viewable but can't be created, edited or
 * deleted until someone signs in again. Nothing is deleted or hidden.
 *
 * This is the last line of defence: every business store calls
 * `assertBusinessWritable()` before it writes, so no screen or future entry
 * point can slip past it. The UI layers on top (`ReadOnlyGate`,
 * `guardBusinessWrite`) only make the block visible and explain it.
 *
 * The lock's source is registered by `accountStore` (kept out of this module
 * so the business stores don't import the account/auth stack). Until it is
 * registered — and for a guest who never signed in — writes are allowed, so
 * the normal guest/Free experience is unchanged. This is separate from the
 * Free plan's invoice limits, which `EntitlementService` enforces on its own.
 */
export class ReadOnlyModeError extends Error {
  constructor() {
    super('Your business data is read-only while you are signed out. Sign in with Google to make changes.');
    this.name = 'ReadOnlyModeError';
  }
}

let readOnlySource: () => boolean = () => false;

/** Called once by `accountStore`. Returns a function restoring the previous source (tests). */
export function setBusinessReadOnlySource(source: () => boolean): () => void {
  const previous = readOnlySource;
  readOnlySource = source;
  return () => {
    readOnlySource = previous;
  };
}

export function isBusinessDataReadOnly(): boolean {
  try {
    return readOnlySource();
  } catch {
    return false;
  }
}

/** Throws `ReadOnlyModeError` when business data is read-only. Call before any business write. */
export function assertBusinessWritable(): void {
  if (isBusinessDataReadOnly()) {
    throw new ReadOnlyModeError();
  }
}

export function isReadOnlyModeError(error: unknown): error is ReadOnlyModeError {
  return error instanceof ReadOnlyModeError;
}

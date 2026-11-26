import type { GoogleProfile } from '@/domain/identity/types';

/**
 * Why a sign-in didn't produce an account. Every one of these means "nobody
 * new is signed in" — callers must not continue to a purchase.
 *  - `not_configured`: no Google client ID in this build / native module missing (e.g. Expo Go, web).
 *  - `play_services`: Google Play services missing or outdated on the device.
 *  - `in_progress`: another sign-in is already open.
 *  - `network`: no connection.
 *  - `invalid_account`: Google answered without a usable account identifier.
 *  - `unknown`: anything else.
 */
export type AuthFailureReason = 'not_configured' | 'play_services' | 'in_progress' | 'network' | 'invalid_account' | 'unknown';

export type AuthSignInResult =
  | { status: 'success'; profile: GoogleProfile }
  /** The user closed the Google account chooser. */
  | { status: 'cancelled' }
  /** `message` is user-facing; `detail` is developer-facing (development builds only) and never contains a token. */
  | { status: 'failed'; reason: AuthFailureReason; message: string; detail?: string };

/**
 * Google authentication and the native Google session — nothing else. It
 * knows nothing about RevenueCat, SQLite or business data; `AccountService`
 * combines it with `IdentityService` and `SubscriptionService`.
 *
 * A future backend slots in here: its implementation would also exchange the
 * Google ID token for a server session, without changing any caller.
 */
export interface AuthService {
  /** False when this build can't sign in at all (no client ID, no native module). */
  isAvailable(): boolean;
  /** Shows Google's native account chooser. Never throws. */
  signIn(): Promise<AuthSignInResult>;
  /** Ends the native Google session so the account chooser appears next time. Best-effort, never throws. */
  signOut(): Promise<void>;
}

/** Test/preview implementation — scriptable, no native module. */
export class FakeAuthService implements AuthService {
  available = true;
  /** What the next `signIn()` resolves with. */
  nextResult: AuthSignInResult = {
    status: 'success',
    profile: { sub: '109876543210987654321', email: 'owner@example.com', name: 'Business Owner', photoUrl: null },
  };
  readonly calls = { signIn: 0, signOut: 0 };

  isAvailable(): boolean {
    return this.available;
  }

  async signIn(): Promise<AuthSignInResult> {
    this.calls.signIn += 1;
    return this.nextResult;
  }

  async signOut(): Promise<void> {
    this.calls.signOut += 1;
  }
}

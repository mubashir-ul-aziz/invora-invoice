import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';
import type * as GoogleSignInModule from '@react-native-google-signin/google-signin';

import { isValidGoogleSubject } from '@/domain/identity/appUserId';
import type { GoogleProfile } from '@/domain/identity/types';

import type { AuthService, AuthSignInResult } from './AuthService';

type GoogleSignInLib = typeof GoogleSignInModule;

/** Android `GoogleSignInStatusCodes` / `CommonStatusCodes` values the library passes through as `error.code`. */
const ANDROID_NETWORK_ERROR = '7';
const ANDROID_DEVELOPER_ERROR = '10';

/** Development-only diagnostics. Never logs tokens, IDs or email addresses. */
function devLog(message: string): void {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log(`[Auth] ${message}`);
  }
}

/**
 * Reads the payload of a JWT without verifying it — used only to cross-check
 * that the ID token was issued for the same `sub` the SDK reported. There is
 * no backend to verify the signature against; a future backend must verify
 * the ID token itself (see GOOGLE_SIGNIN_IMPLEMENTATION_REPORT.md).
 */
function jwtSubject(idToken: string | null): string | null {
  if (!idToken || typeof globalThis.atob !== 'function') return null;
  try {
    const payload = idToken.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const parsed = JSON.parse(globalThis.atob(base64)) as { sub?: unknown };
    return typeof parsed.sub === 'string' ? parsed.sub : null;
  } catch {
    return null;
  }
}

/** True when the binary contains the `RNGoogleSignin` native module (new or old architecture). */
function hasNativeGoogleSignIn(): boolean {
  try {
    return TurboModuleRegistry.get('RNGoogleSignin') != null || NativeModules.RNGoogleSignin != null;
  } catch {
    return false;
  }
}

export interface GoogleAuthConfig {
  /** OAuth *Web* client ID (public, not a secret) — makes Google return an ID token for the account. */
  webClientId: string | undefined;
  /** iOS OAuth client ID. Optional: Metriqo ships on Android. */
  iosClientId?: string | undefined;
}

/**
 * Native Google Sign-In (`@react-native-google-signin/google-signin`, the
 * Android Google Sign-In SDK under the hood). Needs a development/EAS build
 * — Expo Go and web report `not_configured` instead of crashing.
 *
 * The account's identity is Google's `sub` (`user.id`), never the email.
 * Nothing token-related is stored or logged: Metriqo keeps only the
 * `user_identity` row, so after sign-in it needs no network to know who is
 * signed in.
 */
export class GoogleAuthService implements AuthService {
  private lib: GoogleSignInLib | null = null;
  private configured = false;
  private loadFailed = false;

  constructor(
    private readonly config: GoogleAuthConfig,
    private readonly platform: string = Platform.OS,
    private readonly hasNativeModule: () => boolean = hasNativeGoogleSignIn,
  ) {}

  isAvailable(): boolean {
    return (this.platform === 'android' || this.platform === 'ios') && !!this.config.webClientId && !!this.load();
  }

  private load(): GoogleSignInLib | null {
    if (this.lib || this.loadFailed) {
      return this.lib;
    }
    // Check for the native module *before* requiring the JS package: its module body calls
    // `TurboModuleRegistry.getEnforcing('RNGoogleSignin')`, and in dev Metro reports a throwing lazy
    // `require()` to LogBox as a fatal "Uncaught Error" even though the try/catch below handles it.
    if (!this.hasNativeModule()) {
      this.loadFailed = true;
      devLog('Native Google Sign-In module is not in this build (Expo Go / old dev build?). Rebuild the development client.');
      return null;
    }
    try {
      // Lazy, like `react-native-purchases`: importing this module must never require the native code (Jest, web, Expo Go).
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      this.lib = (require('@react-native-google-signin/google-signin') as GoogleSignInLib | undefined) ?? null;
    } catch {
      this.lib = null;
    }
    if (!this.lib) {
      this.loadFailed = true;
      devLog('Native Google Sign-In module failed to load. Use a development build.');
    }
    return this.lib;
  }

  private ready(): GoogleSignInLib | null {
    if (this.platform !== 'android' && this.platform !== 'ios') return null;
    if (!this.config.webClientId) return null;
    const lib = this.load();
    if (!lib) return null;
    if (!this.configured) {
      lib.GoogleSignin.configure({
        webClientId: this.config.webClientId,
        ...(this.config.iosClientId ? { iosClientId: this.config.iosClientId } : {}),
        // Default scopes are `email` + `profile` (with `openid`): enough for the ID and the menu. No Drive/offline access here —
        // Google Drive backup keeps its own, separate authorization.
        offlineAccess: false,
      });
      this.configured = true;
    }
    return lib;
  }

  async signIn(): Promise<AuthSignInResult> {
    const lib = this.ready();
    if (!lib) {
      return {
        status: 'failed',
        reason: 'not_configured',
        message: "Google Sign-In isn't available in this version of the app.",
        detail: !this.config.webClientId
          ? 'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not set for this build.'
          : 'The native Google Sign-In module is missing (Expo Go or web). Use a development build.',
      };
    }
    const { GoogleSignin, statusCodes, isErrorWithCode, isSuccessResponse } = lib;
    try {
      if (this.platform === 'android') {
        await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      }
      const response = await GoogleSignin.signIn();
      if (!isSuccessResponse(response)) {
        return { status: 'cancelled' };
      }
      const { user, idToken } = response.data;
      const sub = user.id;
      if (!isValidGoogleSubject(sub)) {
        return { status: 'failed', reason: 'invalid_account', message: 'Google did not return a usable account. Please try again.' };
      }
      const tokenSub = jwtSubject(idToken);
      if (tokenSub !== null && tokenSub !== sub) {
        devLog('ID token subject does not match the signed-in account; sign-in rejected.');
        return { status: 'failed', reason: 'invalid_account', message: 'Google sign-in could not be verified. Please try again.' };
      }
      const profile: GoogleProfile = {
        sub,
        email: user.email ?? null,
        name: user.name ?? ([user.givenName, user.familyName].filter(Boolean).join(' ') || null),
        photoUrl: user.photo ?? null,
      };
      return { status: 'success', profile };
    } catch (error) {
      const code = isErrorWithCode(error) ? String(error.code) : 'unknown';
      devLog(`Sign-in failed (code ${code}).`);
      if (code === statusCodes.SIGN_IN_CANCELLED) {
        return { status: 'cancelled' };
      }
      if (code === statusCodes.IN_PROGRESS) {
        return { status: 'failed', reason: 'in_progress', message: 'Google sign-in is already open.' };
      }
      if (code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        return {
          status: 'failed',
          reason: 'play_services',
          message: 'Google Play services is missing or out of date on this device. Update it and try again.',
        };
      }
      if (code === ANDROID_NETWORK_ERROR) {
        return { status: 'failed', reason: 'network', message: 'Connect to the internet to sign in with Google.' };
      }
      if (code === ANDROID_DEVELOPER_ERROR) {
        return {
          status: 'failed',
          reason: 'not_configured',
          message: "Google Sign-In isn't set up correctly for this version of the app.",
          detail:
            'DEVELOPER_ERROR (10): the app signing SHA-1 and package name must match an Android OAuth client in the same Google Cloud project as EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID.',
        };
      }
      return { status: 'failed', reason: 'unknown', message: 'Google sign-in failed. Please try again.', detail: `code ${code}` };
    }
  }

  async signOut(): Promise<void> {
    const lib = this.ready();
    if (!lib) return;
    try {
      await lib.GoogleSignin.signOut();
    } catch {
      // Best-effort: Metriqo's own signed-out state is the identity row, not the native session.
    }
  }
}

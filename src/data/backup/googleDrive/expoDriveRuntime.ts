import { AuthRequest, exchangeCodeAsync, refreshAsync, revokeAsync, ResponseType } from 'expo-auth-session';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { DriveUnavailableError } from './GoogleDriveBackupService';
import { SignInCancelledError, type DriveRuntime, type DriveTokenResult } from './ExpoGoogleDriveBackupService';

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  revocationEndpoint: 'https://oauth2.googleapis.com/revoke',
};

/** SecureStore key for the Google Drive session — separate from every RevenueCat/subscription key. */
const TOKENS_STORAGE_KEY = 'metriqo_google_drive_tokens';

/** Must match `android.package` in app.json and the Google Cloud Android OAuth client. */
export const ANDROID_PACKAGE_NAME = 'com.metriqo.invoice';

/**
 * The redirect Google accepts for an installed-app OAuth client:
 *  - Android client (custom URI scheme enabled in its Advanced settings):
 *    the package name as scheme, `com.metriqo.invoice:/oauth2redirect`.
 *    That scheme is registered in app.json (`expo.scheme`).
 *  - iOS client: the reversed client id. Not configured for launch.
 * `EXPO_PUBLIC_GOOGLE_DRIVE_REDIRECT_URI` overrides both, for device testing.
 *
 * The old `metriqo://` redirect is not accepted by Google for Android
 * clients (custom schemes other than the package name are rejected).
 */
export function googleRedirectUri(clientId: string | undefined, os: string = Platform.OS): string {
  const override = process.env.EXPO_PUBLIC_GOOGLE_DRIVE_REDIRECT_URI;
  if (override) return override;
  if (os === 'ios' && clientId) {
    const prefix = clientId.replace(/\.apps\.googleusercontent\.com$/, '');
    return `com.googleusercontent.apps.${prefix}:/oauth2redirect`;
  }
  return `${ANDROID_PACKAGE_NAME}:/oauth2redirect`;
}

function toResult(response: { accessToken: string; refreshToken?: string; expiresIn?: number; scope?: string }): DriveTokenResult {
  return {
    accessToken: response.accessToken,
    refreshToken: response.refreshToken ?? null,
    expiresIn: response.expiresIn ?? null,
    scope: response.scope ?? null,
  };
}

/** The real, device-only runtime for `ExpoGoogleDriveBackupService`. No Jest coverage (native modules). */
export function createExpoDriveRuntime(): DriveRuntime {
  return {
    // Literal `process.env.EXPO_PUBLIC_…` access so Expo inlines it at bundle time.
    getClientId: () => process.env.EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID || undefined,
    getRedirectUri: () => googleRedirectUri(process.env.EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID || undefined),
    readTokens: () => SecureStore.getItemAsync(TOKENS_STORAGE_KEY),
    writeTokens: (raw) => SecureStore.setItemAsync(TOKENS_STORAGE_KEY, raw),
    deleteTokens: () => SecureStore.deleteItemAsync(TOKENS_STORAGE_KEY),

    async authorize(clientId, redirectUri, scopes) {
      const request = new AuthRequest({
        clientId,
        scopes,
        redirectUri,
        responseType: ResponseType.Code,
        usePKCE: true,
        // Always show the account chooser so switching Google accounts is possible.
        extraParams: { prompt: 'select_account' },
      });
      const result = await request.promptAsync(GOOGLE_DISCOVERY);
      if (result.type === 'cancel' || result.type === 'dismiss') {
        throw new SignInCancelledError();
      }
      if (result.type === 'error') {
        const code = result.error?.code ?? result.params?.error ?? 'unknown_error';
        throw new DriveUnavailableError(`Google sign-in failed (${code}). Please try again.`, { reason: code });
      }
      if (result.type !== 'success' || !result.params.code) {
        throw new DriveUnavailableError('Google sign-in failed. Please try again.');
      }
      const tokens = await exchangeCodeAsync(
        {
          clientId,
          code: result.params.code,
          redirectUri,
          extraParams: request.codeVerifier ? { code_verifier: request.codeVerifier } : undefined,
        },
        GOOGLE_DISCOVERY,
      );
      return toResult(tokens);
    },

    async refresh(clientId, refreshToken) {
      return toResult(await refreshAsync({ clientId, refreshToken }, GOOGLE_DISCOVERY));
    },

    async revoke(clientId, token) {
      await revokeAsync({ clientId, token }, GOOGLE_DISCOVERY);
    },

    async isOffline() {
      const state = await Network.getNetworkStateAsync();
      return state.isConnected === false || state.isInternetReachable === false;
    },

    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
  };
}

import { DRIVE_APP_PROPERTY_APP, type DriveBackupFile } from '@/domain/backup/types';
import { utf8ByteLength } from '@/domain/backup/size';

import {
  DriveUnavailableError,
  NotSignedInError,
  OfflineError,
  type DriveUploadOptions,
  type GoogleDriveBackupService,
} from './GoogleDriveBackupService';

/**
 * `drive.appdata` scopes access to *only* the hidden App Data folder — the
 * app can never see or touch the rest of the user's Drive. `openid email`
 * only identify which Google account is connected (`sub` + email for the
 * Backup screen); they grant no access to Drive or anything else.
 */
export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_SCOPES = ['openid', 'email', DRIVE_APPDATA_SCOPE];

const USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const FILE_FIELDS = 'id,name,createdTime,size,md5Checksum,appProperties';

/** Refresh a bit before actual expiry so a request never starts with a token that expires mid-flight. */
const REFRESH_MARGIN_MS = 60_000;
/** Google documents multipart upload for small files; anything larger goes through a resumable session. */
export const MULTIPART_MAX_BYTES = 4 * 1024 * 1024;
/** Hard stop on list paging — 20 × 100 files is far beyond any retention policy. */
const MAX_LIST_PAGES = 20;

export interface StoredTokens {
  accessToken: string;
  refreshToken: string | null;
  /** Epoch ms. */
  expiresAt: number | null;
  /** The connected account's email; absent on sessions from before the email scope was requested. */
  email?: string | null;
  /** OpenID `sub` — the stable Google account id. Absent on sessions from before it was stored. */
  accountId?: string | null;
}

/** The token fields Metriqo needs from an authorization-code exchange or a refresh. */
export interface DriveTokenResult {
  accessToken: string;
  refreshToken: string | null;
  /** Seconds. */
  expiresIn: number | null;
  /** Space-separated granted scopes, when the token endpoint reports them. */
  scope: string | null;
}

/**
 * Everything native the service needs, injected so the token, retry and
 * request logic below can be unit-tested without a device. The real one is
 * `createExpoDriveRuntime()` (`expoDriveRuntime.ts`).
 */
export interface DriveRuntime {
  getClientId(): string | undefined;
  /** The redirect URI registered for this platform's OAuth client. */
  getRedirectUri(): string;
  readTokens(): Promise<string | null>;
  writeTokens(raw: string): Promise<void>;
  deleteTokens(): Promise<void>;
  /** Interactive PKCE sign-in. Throws `SignInCancelledError` when the user backs out. */
  authorize(clientId: string, redirectUri: string, scopes: string[]): Promise<DriveTokenResult>;
  /** Throws an error whose `code` is the OAuth error (`invalid_grant`, …) when Google rejects the refresh, or a plain network error. */
  refresh(clientId: string, refreshToken: string): Promise<DriveTokenResult>;
  revoke(clientId: string, token: string): Promise<void>;
  /** True only when the device definitely has no connection. */
  isOffline(): Promise<boolean>;
  fetch(url: string, init: RequestInit): Promise<Response>;
  now(): number;
}

export class SignInCancelledError extends Error {
  constructor() {
    super('Google sign-in was cancelled.');
    this.name = 'SignInCancelledError';
  }
}

/** OAuth error codes that mean the refresh token itself is dead — the only case that signs the user out. */
const DEAD_GRANT_CODES = new Set(['invalid_grant']);

function oauthErrorCode(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const candidate = err as { code?: unknown; params?: { error?: unknown } };
  if (typeof candidate.params?.error === 'string') return candidate.params.error;
  if (typeof candidate.code === 'string') return candidate.code;
  return null;
}

/** Reads Drive's JSON error body (`{ error: { errors: [{ reason }], status } }`). Never throws. */
export async function readDriveErrorReason(response: Response): Promise<string | null> {
  try {
    const json = (await response.json()) as { error?: { errors?: { reason?: unknown }[]; status?: unknown } };
    const reason = json.error?.errors?.[0]?.reason ?? json.error?.status;
    return typeof reason === 'string' ? reason : null;
  } catch {
    return null;
  }
}

function driveErrorMessage(status: number, reason: string | null): string {
  if (reason === 'storageQuotaExceeded') {
    return 'Your Google Drive is full. Free up space in Google Drive to keep backing up.';
  }
  if (status === 429 || reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
    return 'Google Drive is busy right now. Metriqo will try again shortly.';
  }
  if (reason === 'insufficientPermissions' || reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT') {
    return 'Metriqo no longer has permission to use its Google Drive folder. Sign in again and allow access.';
  }
  return `Google Drive returned an error (HTTP ${status}).`;
}

interface RawDriveFile {
  id: string;
  name: string;
  createdTime: string;
  size?: string;
  md5Checksum?: string;
  appProperties?: Record<string, string>;
}

function toDriveFile(raw: RawDriveFile, fallbackSize: number | null = null): DriveBackupFile {
  return {
    id: raw.id,
    name: raw.name,
    createdAt: raw.createdTime,
    sizeBytes: raw.size ? Number(raw.size) : fallbackSize,
    md5Checksum: raw.md5Checksum ?? null,
    appProperties: raw.appProperties ?? null,
  };
}

/** Drive query for Metriqo backups: tagged files, plus untagged ones uploaded before tagging existed. */
export const METRIQO_BACKUP_QUERY = `trashed = false and (appProperties has { key='app' and value='${DRIVE_APP_PROPERTY_APP}' } or name contains 'metriqo-backup-')`;

/**
 * Real `GoogleDriveBackupService`: OAuth 2.0 authorization code + PKCE via
 * `expo-auth-session` against an **Android OAuth client** (no client secret),
 * and the Drive v3 REST API via `fetch` — no Google SDK dependency.
 *
 * Session rules (the D2/D3 fixes in `METRIQO_AUTO_BACKUP_ARCHITECTURE.md`):
 *  - A 401 from Drive forces one token refresh and one retry; it never
 *    deletes the refresh token.
 *  - Tokens are cleared only when Google says the grant is dead
 *    (`invalid_grant`: revoked access, password change, expired testing-mode
 *    token). A timeout or offline refresh keeps the session.
 *  - Concurrent callers share one in-flight refresh.
 *
 * **Not verified on a device.** Needs a Google Cloud Android OAuth client for
 * `com.metriqo.invoice` + the signing key's SHA-1, its custom URI scheme
 * enabled, and `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` set for the build — see
 * `METRIQO_AUTO_BACKUP_IMPLEMENTATION.md`.
 */
export class ExpoGoogleDriveBackupService implements GoogleDriveBackupService {
  private refreshing: Promise<string> | null = null;

  constructor(private readonly runtime: DriveRuntime) {}

  // --- token storage -------------------------------------------------------

  private async loadTokens(): Promise<StoredTokens | null> {
    const raw = await this.runtime.readTokens();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as StoredTokens;
      return parsed && typeof parsed.accessToken === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }

  private async saveTokens(tokens: StoredTokens): Promise<void> {
    await this.runtime.writeTokens(JSON.stringify(tokens));
  }

  private toStoredTokens(result: DriveTokenResult, previous: StoredTokens | null): StoredTokens {
    return {
      accessToken: result.accessToken,
      // Google omits the refresh token on refresh responses — keep the one we have.
      refreshToken: result.refreshToken ?? previous?.refreshToken ?? null,
      expiresAt: result.expiresIn ? this.runtime.now() + result.expiresIn * 1000 : null,
      email: previous?.email ?? null,
      accountId: previous?.accountId ?? null,
    };
  }

  private async ensureOnline(): Promise<void> {
    let offline = false;
    try {
      offline = await this.runtime.isOffline();
    } catch {
      // Can't tell — let the real request surface the actual problem.
    }
    if (offline) throw new OfflineError();
  }

  /** A currently-valid access token, refreshing first when expired/near expiry (or when `forceRefresh`). */
  private async getValidAccessToken(forceRefresh = false): Promise<string> {
    const tokens = await this.loadTokens();
    if (!tokens) throw new NotSignedInError();
    const isFresh = !tokens.expiresAt || tokens.expiresAt - REFRESH_MARGIN_MS > this.runtime.now();
    if (isFresh && !forceRefresh) return tokens.accessToken;
    if (!this.refreshing) {
      this.refreshing = this.refreshTokens(tokens).finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async refreshTokens(tokens: StoredTokens): Promise<string> {
    if (!tokens.refreshToken) {
      await this.runtime.deleteTokens();
      throw new NotSignedInError('Your Google Drive session expired. Sign in again to continue backing up.');
    }
    const clientId = this.runtime.getClientId();
    if (!clientId) throw new NotSignedInError();
    let refreshed: DriveTokenResult;
    try {
      refreshed = await this.runtime.refresh(clientId, tokens.refreshToken);
    } catch (err) {
      const code = oauthErrorCode(err);
      if (code && DEAD_GRANT_CODES.has(code)) {
        await this.runtime.deleteTokens();
        throw new NotSignedInError('Google Drive access was removed or expired. Sign in again to continue backing up.');
      }
      if (code) {
        // Google answered, but not with a dead grant (e.g. server_error,
        // invalid_client from a misconfigured build) — keep the session.
        throw new DriveUnavailableError(`Couldn't refresh the Google Drive session (${code}).`, { reason: code });
      }
      // No OAuth answer at all: network failure. Keep the session.
      throw new OfflineError("Couldn't reach Google to refresh your Drive session. Metriqo will try again.");
    }
    const next = this.toStoredTokens(refreshed, tokens);
    await this.saveTokens(next);
    return next.accessToken;
  }

  // --- session -------------------------------------------------------------

  isConfigured(): boolean {
    return !!this.runtime.getClientId();
  }

  async isSignedIn(): Promise<boolean> {
    return (await this.loadTokens()) !== null;
  }

  /** Best-effort: identity is display/bookkeeping only, so a failure here never fails sign-in. */
  private async fetchIdentity(accessToken: string): Promise<{ email: string | null; accountId: string | null }> {
    try {
      const response = await this.runtime.fetch(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) return { email: null, accountId: null };
      const json = (await response.json()) as { email?: unknown; sub?: unknown };
      return {
        email: typeof json.email === 'string' ? json.email : null,
        accountId: typeof json.sub === 'string' ? json.sub : null,
      };
    } catch {
      return { email: null, accountId: null };
    }
  }

  async signIn(): Promise<void> {
    await this.ensureOnline();
    const clientId = this.runtime.getClientId();
    if (!clientId) {
      throw new Error(
        'Google Drive backup is not configured for this build (missing EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID). See METRIQO_AUTO_BACKUP_IMPLEMENTATION.md.',
      );
    }

    const result = await this.runtime.authorize(clientId, this.runtime.getRedirectUri(), DRIVE_SCOPES);

    // Google's consent screen lets people untick individual permissions. A
    // token without the Drive app-folder scope can never back up, so it is
    // rejected here instead of failing on every later backup.
    if (result.scope !== null && !result.scope.split(' ').includes(DRIVE_APPDATA_SCOPE)) {
      throw new DriveUnavailableError(
        'Metriqo needs permission to use its private Google Drive folder. Sign in again and allow Google Drive access.',
        { reason: 'insufficientPermissions' },
      );
    }

    // Not revoking a replaced session here on purpose: Google revokes the
    // whole grant for that user, which would also kill the token just issued
    // when the same account signs in again.
    const identity = await this.fetchIdentity(result.accessToken);
    await this.saveTokens({
      ...this.toStoredTokens(result, null),
      email: identity.email,
      accountId: identity.accountId,
    });
  }

  async getAccountEmail(): Promise<string | null> {
    try {
      return (await this.loadTokens())?.email ?? null;
    } catch {
      return null;
    }
  }

  async getAccountId(): Promise<string | null> {
    try {
      const tokens = await this.loadTokens();
      if (!tokens) return null;
      return tokens.accountId ?? tokens.email ?? 'unknown-account';
    } catch {
      return null;
    }
  }

  async signOut(): Promise<void> {
    const tokens = await this.loadTokens();
    await this.runtime.deleteTokens();
    const clientId = this.runtime.getClientId();
    if (tokens?.refreshToken && clientId) {
      // Best-effort — a failed revoke shouldn't block signing out locally.
      await this.runtime.revoke(clientId, tokens.refreshToken).catch(() => undefined);
    }
  }

  // --- Drive requests ------------------------------------------------------

  private async driveFetch(url: string, init: RequestInit, isRetry = false): Promise<Response> {
    await this.ensureOnline();
    const accessToken = await this.getValidAccessToken(isRetry);

    let response: Response;
    try {
      response = await this.runtime.fetch(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      throw new OfflineError();
    }

    if (response.status === 401) {
      if (!isRetry) {
        // Access token rejected (expired early, revoked mid-session): refresh
        // once and retry. The refresh token is kept — only a dead grant at
        // the token endpoint signs the user out.
        return this.driveFetch(url, init, true);
      }
      throw new NotSignedInError('Google Drive rejected this session. Sign in again to continue backing up.');
    }
    if (!response.ok) {
      const reason = await readDriveErrorReason(response);
      throw new DriveUnavailableError(driveErrorMessage(response.status, reason), { status: response.status, reason });
    }
    return response;
  }

  async uploadBackup(fileName: string, content: string, options: DriveUploadOptions = {}): Promise<DriveBackupFile> {
    const metadata: Record<string, unknown> = { name: fileName, parents: ['appDataFolder'], mimeType: 'application/json' };
    if (options.appProperties) metadata.appProperties = options.appProperties;
    const byteLength = utf8ByteLength(content);

    if (byteLength > MULTIPART_MAX_BYTES) {
      return this.resumableUpload(metadata, content, byteLength);
    }

    const boundary = `metriqo-backup-${this.runtime.now()}`;
    const body =
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      `${content}\r\n` +
      `--${boundary}--`;

    const response = await this.driveFetch(`${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=${FILE_FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return toDriveFile((await response.json()) as RawDriveFile, byteLength);
  }

  /** Two-step resumable upload (start a session, then PUT the bytes) for backups above `MULTIPART_MAX_BYTES`. */
  private async resumableUpload(metadata: Record<string, unknown>, content: string, byteLength: number): Promise<DriveBackupFile> {
    const start = await this.driveFetch(`${DRIVE_UPLOAD_URL}?uploadType=resumable&fields=${FILE_FIELDS}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/json',
        'X-Upload-Content-Length': String(byteLength),
      },
      body: JSON.stringify(metadata),
    });
    const sessionUrl = start.headers.get('location') ?? start.headers.get('Location');
    if (!sessionUrl) {
      throw new DriveUnavailableError('Google Drive did not start the upload. Try again in a moment.');
    }
    const response = await this.driveFetch(sessionUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: content,
    });
    return toDriveFile((await response.json()) as RawDriveFile, byteLength);
  }

  async listBackups(): Promise<DriveBackupFile[]> {
    const files: DriveBackupFile[] = [];
    let pageToken: string | null = null;
    for (let page = 0; page < MAX_LIST_PAGES; page += 1) {
      // Built by hand: React Native's URLSearchParams polyfill is incomplete.
      const params: Record<string, string> = {
        spaces: 'appDataFolder',
        q: METRIQO_BACKUP_QUERY,
        fields: `nextPageToken,files(${FILE_FIELDS})`,
        orderBy: 'createdTime desc',
        pageSize: '100',
      };
      if (pageToken) params.pageToken = pageToken;
      const query = Object.entries(params)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join('&');
      const response = await this.driveFetch(`${DRIVE_FILES_URL}?${query}`, { method: 'GET' });
      const json = (await response.json()) as { files?: RawDriveFile[]; nextPageToken?: string };
      files.push(...(json.files ?? []).map((file) => toDriveFile(file)));
      pageToken = json.nextPageToken ?? null;
      if (!pageToken) break;
    }
    return files.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  }

  async downloadBackup(fileId: string): Promise<string> {
    const response = await this.driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`, { method: 'GET' });
    return response.text();
  }

  async deleteBackup(fileId: string): Promise<void> {
    try {
      await this.driveFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
    } catch (err) {
      // Already gone is the outcome the caller wanted.
      if (err instanceof DriveUnavailableError && err.status === 404) return;
      throw err;
    }
  }
}

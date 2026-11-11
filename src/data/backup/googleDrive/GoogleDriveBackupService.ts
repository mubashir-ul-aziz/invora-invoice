import type { DriveBackupFile } from '@/domain/backup/types';

/** Thrown when there is no network path to Google at all (airplane mode, no Wi-Fi/cell) — distinct from `DriveUnavailableError` so the UI can say "you're offline" instead of "Google Drive is having trouble". */
export class OfflineError extends Error {
  constructor(message = "You're offline — connect to the internet to back up or restore.") {
    super(message);
    this.name = 'OfflineError';
  }
}

/**
 * Thrown when the device is online but Google Drive itself rejects/fails the
 * request (outage, rate limit, quota, a non-2xx response). `status` and
 * `reason` (Drive's `error.errors[0].reason`, e.g. `storageQuotaExceeded`,
 * `rateLimitExceeded`) let the automatic-backup retry policy tell a full
 * Drive from a temporary outage — see `domain/backup/retryPolicy.ts`.
 */
export class DriveUnavailableError extends Error {
  readonly status: number | null;
  readonly reason: string | null;

  constructor(
    message = "Google Drive isn't available right now. Try again in a moment.",
    details: { status?: number | null; reason?: string | null } = {},
  ) {
    super(message);
    this.name = 'DriveUnavailableError';
    this.status = details.status ?? null;
    this.reason = details.reason ?? null;
  }
}

/** Thrown when the app isn't signed in to a Google account, or the session can no longer be refreshed (revoked access, expired grant). */
export class NotSignedInError extends Error {
  constructor(message = 'Sign in with Google before backing up or restoring.') {
    super(message);
    this.name = 'NotSignedInError';
  }
}

/** Optional per-upload metadata, stored as Drive `appProperties` (private to this app, max 124 bytes per key+value). */
export interface DriveUploadOptions {
  appProperties?: Record<string, string>;
}

/**
 * The one door `BackupService` uses to reach Google Drive — never a live
 * data source (`MVP_BUILD_PLAN.md` §4: "Google Drive is a backup destination
 * only"), just a place to put/get one JSON file per backup. Every method can
 * throw `OfflineError`, `DriveUnavailableError` or `NotSignedInError`;
 * callers (see `BackupService`) catch those and turn them into a failed
 * `BackupLogEntry` rather than letting them bubble into the UI as a raw
 * exception.
 *
 * Backups are stored in Drive's **App Data folder** (`spaces: appDataFolder`,
 * scope `drive.appdata`) — a hidden, per-app storage area the user's Drive UI
 * never shows and no other app can read. Signing out of/reinstalling the app
 * doesn't touch the user's visible Drive files.
 *
 * Google Drive sign-in is completely separate from RevenueCat: nothing here
 * reads or writes the subscription identity.
 */
export interface GoogleDriveBackupService {
  /** Whether this build has a Google OAuth client id at all. When false the Backup screen hides Google Drive entirely. */
  isConfigured(): boolean;
  /** Whether the app currently holds a usable (or refreshable) Google sign-in. */
  isSignedIn(): Promise<boolean>;
  /** Runs the Google OAuth flow. Resolves once signed in; throws if the user cancels or the device is offline. */
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  /** The connected Google account's email, or null when signed out or unknown. Never throws. */
  getAccountEmail(): Promise<string | null>;
  /** A stable id for the connected Google account (OpenID `sub`; falls back to the email for sessions from before `sub` was stored), or null when signed out. Never throws. */
  getAccountId(): Promise<string | null>;
  /** Uploads `content` as a new file named `fileName` into the App Data folder. */
  uploadBackup(fileName: string, content: string, options?: DriveUploadOptions): Promise<DriveBackupFile>;
  /** Every Metriqo backup file in the App Data folder (all pages), newest first. */
  listBackups(): Promise<DriveBackupFile[]>;
  downloadBackup(fileId: string): Promise<string>;
  deleteBackup(fileId: string): Promise<void>;
}

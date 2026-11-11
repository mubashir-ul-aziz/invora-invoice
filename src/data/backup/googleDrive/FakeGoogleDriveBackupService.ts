import { generateLocalId } from '@/lib/id';
import { utf8ByteLength } from '@/domain/backup/size';
import type { DriveBackupFile } from '@/domain/backup/types';

import {
  DriveUnavailableError,
  NotSignedInError,
  OfflineError,
  type DriveUploadOptions,
  type GoogleDriveBackupService,
} from './GoogleDriveBackupService';

interface StoredFile {
  meta: DriveBackupFile;
  content: string;
}

/**
 * Jest-safe double every backup test injects instead of the real
 * `ExpoGoogleDriveBackupService`. Configurable failure modes cover offline,
 * Drive outages, a full Drive, a revoked session and a corrupted upload
 * without a device or real network.
 */
export class FakeGoogleDriveBackupService implements GoogleDriveBackupService {
  private signedIn = false;
  private files: StoredFile[] = [];
  /** When true, every method throws `OfflineError` — simulates airplane mode / no network. */
  simulateOffline = false;
  /** When true, every method throws `DriveUnavailableError` — simulates a Drive-side outage/failure while the device itself is online. */
  simulateUnavailable = false;
  /** When set, the next `uploadBackup()` throws this (then clears it). */
  nextUploadError: Error | null = null;
  /** When true, the next upload reports a size that doesn't match what was sent (a corrupted/truncated upload). */
  corruptNextUpload = false;
  /** The `md5Checksum` uploads report (null = Drive reported none). */
  reportedMd5: string | null = null;
  /** When set, called for every upload — lets tests pause an upload mid-flight. */
  onUpload: (() => Promise<void>) | null = null;
  uploadCount = 0;
  /** The email `signIn()` connects as; null models a session whose email is unknown. */
  accountEmail: string | null = 'owner@example.com';
  accountId: string | null = 'google-sub-owner';
  /** Monotonic fake clock for `createdTime`, so ordering is deterministic even within one millisecond. */
  private tick = Date.parse('2026-01-01T00:00:00.000Z');

  private guard(): void {
    if (this.simulateOffline) {
      throw new OfflineError();
    }
    if (this.simulateUnavailable) {
      throw new DriveUnavailableError(undefined, { status: 503 });
    }
  }

  private requireSignedIn(): void {
    if (!this.signedIn) {
      throw new NotSignedInError();
    }
  }

  private nextCreatedTime(): string {
    this.tick += 1000;
    return new Date(this.tick).toISOString();
  }

  /** Whether the "build" has a Google client id. */
  configured = true;

  isConfigured(): boolean {
    return this.configured;
  }

  async isSignedIn(): Promise<boolean> {
    return this.signedIn;
  }

  async signIn(): Promise<void> {
    this.guard();
    this.signedIn = true;
  }

  async signOut(): Promise<void> {
    this.signedIn = false;
  }

  async getAccountEmail(): Promise<string | null> {
    return this.signedIn ? this.accountEmail : null;
  }

  async getAccountId(): Promise<string | null> {
    return this.signedIn ? this.accountId : null;
  }

  async uploadBackup(fileName: string, content: string, options: DriveUploadOptions = {}): Promise<DriveBackupFile> {
    this.guard();
    this.requireSignedIn();
    this.uploadCount += 1;
    if (this.onUpload) {
      await this.onUpload();
    }
    if (this.nextUploadError) {
      const error = this.nextUploadError;
      this.nextUploadError = null;
      throw error;
    }
    const size = utf8ByteLength(content);
    const meta: DriveBackupFile = {
      id: generateLocalId('drivefile_'),
      name: fileName,
      createdAt: this.nextCreatedTime(),
      sizeBytes: this.corruptNextUpload ? size - 1 : size,
      md5Checksum: this.reportedMd5,
      appProperties: options.appProperties ?? null,
    };
    this.corruptNextUpload = false;
    this.files.push({ meta, content });
    return meta;
  }

  async listBackups(): Promise<DriveBackupFile[]> {
    this.guard();
    this.requireSignedIn();
    return [...this.files].map((f) => f.meta).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async downloadBackup(fileId: string): Promise<string> {
    this.guard();
    this.requireSignedIn();
    const file = this.files.find((f) => f.meta.id === fileId);
    if (!file) {
      throw new DriveUnavailableError('That backup file no longer exists on Google Drive.', { status: 404 });
    }
    return file.content;
  }

  async deleteBackup(fileId: string): Promise<void> {
    this.guard();
    this.requireSignedIn();
    this.files = this.files.filter((f) => f.meta.id !== fileId);
  }

  /** Test-only helper for seeding a "backup already exists on Drive" scenario without going through `uploadBackup()`. */
  seedFile(content: string, name = 'seed.json', extra: Partial<DriveBackupFile> = {}): DriveBackupFile {
    const meta: DriveBackupFile = {
      id: generateLocalId('drivefile_'),
      name,
      createdAt: this.nextCreatedTime(),
      sizeBytes: utf8ByteLength(content),
      md5Checksum: null,
      appProperties: null,
      ...extra,
    };
    this.files.push({ meta, content });
    return meta;
  }
}

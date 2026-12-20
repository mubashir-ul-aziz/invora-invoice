import type { BackupImageAsset } from '@/domain/backup/types';

/** Which business image a file holds — used only to name the file (`logo-…`, `signature-…`, `stamp-…`). */
export type BrandImageKind = 'logo' | 'signature' | 'stamp';

/**
 * Reads and writes the image files a backup embeds (the business logo, the
 * owner's signature and the company stamp). Kept behind an interface so the
 * backup/restore orchestration can be tested without the native file system
 * — see `InMemoryBackupAssetStore`.
 */
export interface BackupAssetStore {
  /** Reads an image file for embedding. Never throws: a missing/unreadable/oversized file resolves to null and the backup is made without it. */
  readImage(uri: string): Promise<BackupImageAsset | null>;
  /** Writes an embedded image to a new durable file in this app's own storage and returns its uri. */
  writeLogo(asset: BackupImageAsset, kind?: BrandImageKind): Promise<string>;
  exists(uri: string): Promise<boolean>;
  /** Best-effort delete. Only ever removes files inside this store's own directory (`isManaged`). */
  delete(uri: string): Promise<void>;
  /** True for files this store created — the only ones it will ever delete. */
  isManaged(uri: string): boolean;
  /**
   * Copies a picked image (an image-picker cache file the OS may clear) into
   * this store's durable directory and returns the new uri. A `data:` uri (a
   * drawn signature) is written out as a file the same way. Already-managed
   * uris are returned as-is. Never throws: if the copy fails, the original
   * uri is returned so saving the profile still works.
   */
  importLogo(uri: string, kind?: BrandImageKind): Promise<string>;
}

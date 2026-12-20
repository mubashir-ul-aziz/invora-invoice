import { BACKUP_SIGNATURE_MIME_TYPES, type BackupImageAsset } from '@/domain/backup/types';
import { parseDataUri } from '@/domain/shared/dataUri';

import type { BackupAssetStore, BrandImageKind } from './BackupAssetStore';

const MANAGED_PREFIX = 'memory://branding/';

/** A `data:` image uri as an asset (base64), like the real store writes it out. */
function assetFromDataUri(uri: string): BackupImageAsset | null {
  const parsed = parseDataUri(uri);
  const mimeType = BACKUP_SIGNATURE_MIME_TYPES.find((type) => type === parsed?.mimeType);
  if (!parsed || !mimeType) return null;
  const base64 = parsed.encoding === 'base64' ? parsed.data : btoa(parsed.data);
  return { mimeType, base64 };
}

/** Test double for `BackupAssetStore`: files are entries in a map, keyed by uri. */
export class InMemoryBackupAssetStore implements BackupAssetStore {
  readonly files = new Map<string, BackupImageAsset>();
  private counter = 0;
  /** When set, the next `writeLogo()` throws it. */
  failNextWrite: Error | null = null;

  async readImage(uri: string): Promise<BackupImageAsset | null> {
    return this.files.get(uri) ?? null;
  }

  async writeLogo(asset: BackupImageAsset, kind: BrandImageKind = 'logo'): Promise<string> {
    if (this.failNextWrite) {
      const error = this.failNextWrite;
      this.failNextWrite = null;
      throw error;
    }
    this.counter += 1;
    const uri = `${MANAGED_PREFIX}${kind}-${this.counter}`;
    this.files.set(uri, asset);
    return uri;
  }

  async exists(uri: string): Promise<boolean> {
    return this.files.has(uri);
  }

  async delete(uri: string): Promise<void> {
    if (this.isManaged(uri)) {
      this.files.delete(uri);
    }
  }

  isManaged(uri: string): boolean {
    return uri.startsWith(MANAGED_PREFIX);
  }

  async importLogo(uri: string, kind: BrandImageKind = 'logo'): Promise<string> {
    if (this.isManaged(uri)) return uri;
    const asset = this.files.get(uri) ?? assetFromDataUri(uri);
    if (!asset) return uri;
    try {
      return await this.writeLogo(asset, kind);
    } catch {
      return uri;
    }
  }
}

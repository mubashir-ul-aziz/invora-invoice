import { utf8ByteLength } from '@/domain/backup/size';
import { isDataUri } from '@/domain/shared/dataUri';
import {
  countBackupTables,
  type BackupAssets,
  type BackupCounts,
  type BackupImageAsset,
  type BackupPayload,
  type BackupPreview,
  type BackupTables,
} from '@/domain/backup/types';
import { buildBackupPayload, previewBackup, serializeBackupPayload, validateBackupPayload } from '@/domain/backup/validation';

import type { BackupRepository } from './BackupRepository';
import { fallbackContentHasher, type ContentHasher } from './ContentHasher';
import type { BackupAssetStore, BrandImageKind } from './files/BackupAssetStore';

/** A freshly made backup, ready to write to Drive, the cloud or a file. */
export interface CreatedBackup {
  payload: BackupPayload;
  /** The exact file content. */
  content: string;
  sizeBytes: number;
  counts: BackupCounts;
  /** The business row's logo path on this device at backup time (the payload itself carries the image, not the path). */
  sourceLogoUri: string | null;
  /** `backup_state.data_revision` the rows were read at — what a successful upload marks as backed up. */
  revision: number;
  /** Fingerprint of `tables` + `assets` (not `createdAt`), for "skip if unchanged". */
  contentHash: string;
}

/** A backup file that passed every check in `validateBackupPayload()` — the only thing `apply()` accepts. */
export interface InspectedBackup {
  payload: BackupPayload;
  preview: BackupPreview;
}

/**
 * The one backup format, shared by Google Drive (`BackupService`), the
 * optional cloud (`CloudBackupService`) and local files
 * (`LocalBackupService`): how a backup is assembled from the database, how a
 * file is checked, and how a checked backup replaces the local data.
 */
export class BackupPayloadService {
  constructor(
    private readonly backupRepository: BackupRepository,
    private readonly assets: BackupAssetStore,
    private readonly appVersion: string,
    private readonly now: () => number = Date.now,
    private readonly hasher: ContentHasher = fallbackContentHasher,
  ) {}

  /**
   * Reads every backed-up table and embeds the logo image. The payload's
   * `business.logoUri` is cleared — a device path means nothing on another
   * device; restore recreates it from the embedded image.
   */
  async create(createdAt: number = this.now()): Promise<CreatedBackup> {
    const { revision, tables } = await this.backupRepository.exportSnapshot();
    const sourceLogoUri = tables.business[0]?.logoUri ?? null;
    const logo = sourceLogoUri ? await this.assets.readImage(sourceLogoUri) : null;
    const signature = await this.embed(tables.business[0]?.signatureUri, 'signature');
    const stamp = await this.embed(tables.business[0]?.stampUri, 'stamp');
    const portable: BackupTables = {
      ...tables,
      business: tables.business.map((row) => ({
        ...row,
        logoUri: null,
        ...portableUri(row, 'signatureUri'),
        ...portableUri(row, 'stampUri'),
      })),
    };
    const assets: BackupAssets = { logo, ...(signature ? { signature } : {}), ...(stamp ? { stamp } : {}) };
    const payload = buildBackupPayload(portable, assets, this.appVersion, createdAt);
    const content = serializeBackupPayload(payload);
    const contentHash = await this.hasher.fingerprint(JSON.stringify({ tables: payload.tables, assets: payload.assets }));
    return {
      payload,
      content,
      sizeBytes: utf8ByteLength(content),
      counts: countBackupTables(tables),
      sourceLogoUri,
      revision,
      contentHash,
    };
  }

  /** MD5 of a backup file's exact content, to compare with what Drive stored. Null when unavailable. */
  md5Of(content: string): Promise<string | null> {
    return this.hasher.md5(content);
  }

  /** Validates a backup file's content. Throws `BackupValidationError`; never touches the database. */
  inspect(raw: string): InspectedBackup {
    const payload = validateBackupPayload(raw);
    return { payload, preview: previewBackup(payload, utf8ByteLength(raw)) };
  }

  /**
   * Replaces the local business data with an inspected backup, atomically
   * (`BackupRepository.restoreAll()` is one transaction). The embedded logo
   * is written to a new durable file *before* the transaction; if the
   * transaction fails, that new file is deleted again and the old data and
   * old logo are untouched. Only after success is the previous logo file
   * removed — and only if this app created it.
   *
   * A version-1 backup carries no image, only a device path: it's kept if
   * that file still exists on this device (same-device restore), otherwise
   * the logo is left empty rather than pointing at a missing file.
   */
  async apply(inspected: InspectedBackup, previousLogoUri: string | null = null): Promise<void> {
    const { payload } = inspected;
    let newLogoUri: string | null = null;
    let logoUri: string | null = null;
    /** Every file written for this restore — deleted again if the restore fails. */
    const written: string[] = [];
    let signatureUri: string | null = null;
    let stampUri: string | null = null;

    const business = payload.tables.business[0];
    try {
      if (business) {
        if (payload.assets.logo) {
          newLogoUri = await this.assets.writeLogo(payload.assets.logo);
          written.push(newLogoUri);
          logoUri = newLogoUri;
        } else if (business.logoUri && (await this.assets.exists(business.logoUri))) {
          logoUri = business.logoUri;
        }
        signatureUri = await this.restoreImage(payload.assets.signature, business.signatureUri, 'signature', written);
        stampUri = await this.restoreImage(payload.assets.stamp, business.stampUri, 'stamp', written);
      }

      const tables: BackupTables = {
        ...payload.tables,
        business: payload.tables.business.map((row) => ({
          ...row,
          logoUri,
          // Only rows that know these columns (or now have an image) carry them, so older backups restore unchanged.
          ...(row.signatureUri !== undefined || signatureUri ? { signatureUri } : {}),
          ...(row.stampUri !== undefined || stampUri ? { stampUri } : {}),
        })),
      };

      await this.backupRepository.restoreAll(tables);
    } catch (error) {
      for (const uri of written) {
        await this.assets.delete(uri);
      }
      throw error;
    }

    if (previousLogoUri && previousLogoUri !== logoUri && this.assets.isManaged(previousLogoUri)) {
      await this.assets.delete(previousLogoUri);
    }
  }

  /** The signature/stamp image to embed in a backup: null when there is none, it is a `data:` uri (kept in the row instead), or its file can't be read. */
  private async embed(uri: string | null | undefined, kind: 'signature' | 'stamp'): Promise<BackupImageAsset | null> {
    const asset = uri && !isDataUri(uri) ? await this.assets.readImage(uri) : null;
    // Only a signature may be an SVG (`BACKUP_SIGNATURE_MIME_TYPES`); never write a backup that restore would reject.
    return asset && (kind === 'signature' || asset.mimeType !== 'image/svg+xml') ? asset : null;
  }

  /**
   * Where a restored signature/stamp lives on this device: a new file from the embedded image, else the row's own
   * `data:` uri (portable as is), else the row's file if it still exists here (same-device restore), else none.
   */
  private async restoreImage(
    asset: BackupImageAsset | null | undefined,
    rowUri: string | null | undefined,
    kind: BrandImageKind,
    written: string[],
  ): Promise<string | null> {
    if (asset) {
      const uri = await this.assets.writeLogo(asset, kind);
      written.push(uri);
      return uri;
    }
    if (rowUri && (isDataUri(rowUri) || (await this.assets.exists(rowUri)))) {
      return rowUri;
    }
    return null;
  }
}

/**
 * A signature/stamp uri as the backup carries it: a device file path means nothing on another device (the image is
 * embedded instead), so it becomes null; a `data:` uri is the image itself and is kept. Rows without the column
 * (older test fixtures) stay without it.
 */
function portableUri(
  row: BackupTables['business'][number],
  key: 'signatureUri' | 'stampUri',
): Partial<BackupTables['business'][number]> {
  const value = row[key];
  if (value === undefined) return {};
  return { [key]: value && isDataUri(value) ? value : null };
}

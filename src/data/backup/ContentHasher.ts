import { computeChecksum } from '@/domain/backup/checksum';

/**
 * Hashes used by automatic backup — never part of the backup file format
 * (the file keeps its FNV `checksum`, so every older build can still read it).
 */
export interface ContentHasher {
  /** Strong content fingerprint (SHA-256 hex on device) for "skip if unchanged". */
  fingerprint(content: string): Promise<string>;
  /** MD5 hex of the UTF-8 bytes — the same value Drive reports as `md5Checksum`. Null when unavailable. */
  md5(content: string): Promise<string | null>;
}

/**
 * Dependency-free fallback for tests and non-native environments. The
 * fingerprint is the existing 32-bit FNV checksum (fine for tests, too weak
 * for production "unchanged" decisions); no MD5, so upload verification
 * falls back to the byte-size check.
 */
export const fallbackContentHasher: ContentHasher = {
  fingerprint: async (content) => `fnv:${computeChecksum(content)}`,
  md5: async () => null,
};

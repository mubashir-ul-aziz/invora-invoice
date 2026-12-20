import { create } from 'zustand';

import type { BackupAssetStore } from '@/data/backup/files/BackupAssetStore';
import type { BusinessRepository } from '@/data/business/BusinessRepository';
import { getBackupAssetStore, getBusinessRepository } from '@/data/container';
import type { BusinessProfile, BusinessProfileInput } from '@/domain/business/types';

import { assertBusinessWritable } from './businessWriteGuard';

export type BusinessProfileStatus = 'idle' | 'loading' | 'saving' | 'ready' | 'error';

interface BusinessProfileState {
  status: BusinessProfileStatus;
  profile: BusinessProfile | null;
  error: string | null;
  load: () => Promise<void>;
  save: (input: BusinessProfileInput) => Promise<BusinessProfile>;
}

/**
 * Dependencies are resolved lazily (not at module-eval time) so tests can
 * swap the repository via `createBusinessProfileStore` before anything
 * touches the database — same pattern as `businessCardStore`.
 */
export function createBusinessProfileStore(
  repository: BusinessRepository = getBusinessRepository(),
  assets: Pick<BackupAssetStore, 'importLogo' | 'isManaged'> = getBackupAssetStore(),
) {
  /**
   * Logos must live in durable app storage: the image picker returns a cache
   * file Android may clear, after which backups silently lose the logo.
   * Previously-saved logos are copied once (old files are kept, since frozen
   * invoice snapshots may still point at them).
   */
  const durableLogo = async (uri: string | null): Promise<string | null> =>
    uri && !assets.isManaged(uri) ? assets.importLogo(uri) : uri;

  /**
   * Same for the signature and stamp; a drawn signature (a `data:` uri) is written out as an `.svg` file here, so
   * each invoice freezes a short path rather than the whole drawing. Left out (`undefined`) stays left out, so the
   * save keeps the stored value. Never fails the save: on any error the uri is kept as given.
   */
  const durableImage = async (uri: string | null | undefined, kind: 'signature' | 'stamp') =>
    uri && !assets.isManaged(uri) ? assets.importLogo(uri, kind).catch(() => uri) : uri;

  return create<BusinessProfileState>((set) => ({
    status: 'idle',
    profile: null,
    error: null,

    load: async () => {
      set({ status: 'loading', error: null });
      try {
        let profile = await repository.getProfile();
        if (profile?.logoUri) {
          const logoUri = await durableLogo(profile.logoUri).catch(() => profile!.logoUri);
          if (logoUri !== profile.logoUri) {
            const { id: _id, updatedAt: _updatedAt, businessCode: _businessCode, ...input } = profile;
            profile = await repository.saveProfile({ ...input, logoUri }).catch(() => profile);
          }
        }
        set({ profile, status: 'ready' });
      } catch (err) {
        set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
      }
    },

    save: async (input: BusinessProfileInput) => {
      assertBusinessWritable();
      set({ status: 'saving', error: null });
      try {
        const logoUri = await durableLogo(input.logoUri).catch(() => input.logoUri);
        const signatureUri = await durableImage(input.signatureUri, 'signature');
        const stampUri = await durableImage(input.stampUri, 'stamp');
        const profile = await repository.saveProfile({
          ...input,
          logoUri,
          ...(signatureUri !== undefined ? { signatureUri } : {}),
          ...(stampUri !== undefined ? { stampUri } : {}),
        });
        set({ profile, status: 'ready' });
        return profile;
      } catch (err) {
        set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
        throw err;
      }
    },
  }));
}

/** App-wide singleton store, wired to the real (SQLite) repository. */
export const useBusinessProfileStore = createBusinessProfileStore();

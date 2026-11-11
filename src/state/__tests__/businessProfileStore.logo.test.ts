import { InMemoryBackupAssetStore } from '@/data/backup/files/InMemoryBackupAssetStore';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';

import { createBusinessProfileStore } from '../businessProfileStore';

const PICKER_URI = 'file:///cache/ImagePicker/logo.jpg';

function setup() {
  const repository = new InMemoryBusinessRepository();
  const assets = new InMemoryBackupAssetStore();
  assets.files.set(PICKER_URI, { mimeType: 'image/jpeg', base64: 'AAAA' });
  return { repository, assets, store: createBusinessProfileStore(repository, assets) };
}

describe('businessProfileStore — durable logo (D10)', () => {
  it('copies a picked logo out of the picker cache into durable storage on save', async () => {
    const { store, assets } = setup();

    const profile = await store.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', logoUri: PICKER_URI });

    expect(profile.logoUri).not.toBe(PICKER_URI);
    expect(assets.isManaged(profile.logoUri as string)).toBe(true);
    await expect(assets.readImage(profile.logoUri as string)).resolves.toEqual({ mimeType: 'image/jpeg', base64: 'AAAA' });
  });

  it('migrates a logo saved before this change the next time the profile loads', async () => {
    const { store, repository, assets } = setup();
    await repository.saveProfile({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', logoUri: PICKER_URI });

    await store.getState().load();

    const saved = await repository.getProfile();
    expect(assets.isManaged(saved?.logoUri as string)).toBe(true);
    expect(store.getState().profile?.logoUri).toBe(saved?.logoUri);
  });

  it('keeps the original path when the file can no longer be read, and never blocks saving', async () => {
    const { store } = setup();

    const profile = await store.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', logoUri: 'file:///gone.png' });

    expect(profile.logoUri).toBe('file:///gone.png');
  });

  it('leaves an already-durable logo and a removed logo alone', async () => {
    const { store, assets } = setup();
    const durable = await assets.writeLogo({ mimeType: 'image/png', base64: 'BBBB' });

    await expect(store.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', logoUri: durable })).resolves.toMatchObject({ logoUri: durable });
    await expect(store.getState().save({ ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme', logoUri: null })).resolves.toMatchObject({ logoUri: null });
  });
});

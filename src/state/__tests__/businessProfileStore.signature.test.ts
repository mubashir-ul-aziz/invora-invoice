import { InMemoryBackupAssetStore } from '@/data/backup/files/InMemoryBackupAssetStore';
import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { svgToDataUri } from '@/domain/business/signature';
import { EMPTY_BUSINESS_PROFILE_INPUT } from '@/domain/business/types';

import { createBusinessProfileStore } from '../businessProfileStore';

const DRAWN = svgToDataUri('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>');
const STAMP_PHOTO = 'file:///cache/ImagePicker/stamp.jpg';
const base = { ...EMPTY_BUSINESS_PROFILE_INPUT, businessName: 'Acme' };

function setup() {
  const repository = new InMemoryBusinessRepository();
  const assets = new InMemoryBackupAssetStore();
  assets.files.set(STAMP_PHOTO, { mimeType: 'image/jpeg', base64: 'AAAA' });
  return { repository, assets, store: createBusinessProfileStore(repository, assets) };
}

describe('businessProfileStore — signature and stamp', () => {
  it('saves a drawn signature as a durable .svg file and a picked stamp as a durable copy', async () => {
    const { store, assets } = setup();

    const profile = await store.getState().save({ ...base, signatureUri: DRAWN, stampUri: STAMP_PHOTO });

    expect(profile.signatureUri).toMatch(/^memory:\/\/branding\/signature-/);
    expect(profile.stampUri).toMatch(/^memory:\/\/branding\/stamp-/);
    await expect(assets.readImage(profile.signatureUri!)).resolves.toEqual({
      mimeType: 'image/svg+xml',
      base64: btoa('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>'),
    });
    await expect(assets.readImage(profile.stampUri!)).resolves.toEqual({ mimeType: 'image/jpeg', base64: 'AAAA' });
  });

  it('keeps the stored signature and stamp when a save leaves them out, and clears them with null', async () => {
    const { store } = setup();
    const first = await store.getState().save({ ...base, signatureUri: DRAWN, stampUri: STAMP_PHOTO, signatoryName: 'Ali' });

    const renamed = await store.getState().save({ ...base, businessName: 'Renamed' });
    expect(renamed).toMatchObject({ signatureUri: first.signatureUri, stampUri: first.stampUri, signatoryName: 'Ali' });

    const cleared = await store.getState().save({ ...base, signatureUri: null, stampUri: null, signatoryName: null });
    expect(cleared).toMatchObject({ signatureUri: null, stampUri: null, signatoryName: null });
  });

  it('never blocks saving when the copy fails: the uri is kept as given', async () => {
    const { store } = setup();
    const profile = await store.getState().save({ ...base, stampUri: 'file:///gone.png' });
    expect(profile.stampUri).toBe('file:///gone.png');
  });
});

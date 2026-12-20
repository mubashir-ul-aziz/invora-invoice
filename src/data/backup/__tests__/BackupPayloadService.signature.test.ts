import { realisticBackupTables } from '@/domain/backup/testFixtures';
import type { BackupTables } from '@/domain/backup/types';
import { BackupValidationError, buildBackupPayload, serializeBackupPayload } from '@/domain/backup/validation';

import { createBackupHarness } from '../testHarness';

const SIGNATURE = { mimeType: 'image/svg+xml' as const, base64: 'PHN2Zy8+' };
const STAMP = { mimeType: 'image/png' as const, base64: 'iVBORw0KGgo=' };
const SIGNATURE_FILE = 'file:///data/branding/signature-1.svg';
const STAMP_FILE = 'file:///data/branding/stamp-1.png';

function withSignature(signatureUri: string | null, stampUri: string | null): BackupTables {
  const tables = realisticBackupTables();
  return {
    ...tables,
    business: [{ ...tables.business[0], signatureUri, stampUri, signatoryName: 'Ali Khan', signatoryTitle: 'Owner' }],
  };
}

function sourceWithImages() {
  const source = createBackupHarness({ seed: withSignature(SIGNATURE_FILE, STAMP_FILE) });
  source.assets.files.set(SIGNATURE_FILE, SIGNATURE);
  source.assets.files.set(STAMP_FILE, STAMP);
  return source;
}

describe('backups carry the signature and stamp', () => {
  it('embeds both images and drops the device paths; the name and title travel in the row', async () => {
    const { payload } = await sourceWithImages().payloads.create();

    expect(payload.assets.signature).toEqual(SIGNATURE);
    expect(payload.assets.stamp).toEqual(STAMP);
    expect(payload.tables.business[0]).toMatchObject({
      signatureUri: null,
      stampUri: null,
      signatoryName: 'Ali Khan',
      signatoryTitle: 'Owner',
    });
  });

  it('restores them to new durable files on another device', async () => {
    const { content } = await sourceWithImages().payloads.create();

    const target = createBackupHarness();
    await target.payloads.apply(target.payloads.inspect(content));

    const [business] = (await target.backupRepository.exportAll()).business;
    expect(business.signatureUri).toMatch(/^memory:\/\/branding\/signature-/);
    expect(business.stampUri).toMatch(/^memory:\/\/branding\/stamp-/);
    await expect(target.assets.readImage(business.signatureUri!)).resolves.toEqual(SIGNATURE);
    await expect(target.assets.readImage(business.stampUri!)).resolves.toEqual(STAMP);
    expect(business).toMatchObject({ signatoryName: 'Ali Khan', signatoryTitle: 'Owner' });
  });

  it('deletes every file it wrote when the restore fails', async () => {
    const { content } = await sourceWithImages().payloads.create();

    const target = createBackupHarness();
    target.backupRepository.simulateFailureOnRestore = new Error('constraint failed');

    await expect(target.payloads.apply(target.payloads.inspect(content))).rejects.toThrow('constraint failed');
    expect(target.assets.files.size).toBe(0);
  });

  it('keeps a web data: uri in the row itself (it is the image), and restores it as is', async () => {
    const dataUri = 'data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E';
    const source = createBackupHarness({ seed: withSignature(dataUri, null) });
    const { payload, content } = await source.payloads.create();
    expect(payload.assets.signature).toBeUndefined();
    expect(payload.tables.business[0].signatureUri).toBe(dataUri);

    const target = createBackupHarness();
    await target.payloads.apply(target.payloads.inspect(content));
    expect((await target.backupRepository.exportAll()).business[0].signatureUri).toBe(dataUri);
  });

  it('adds nothing to the backup of a business without them, so its content is unchanged', async () => {
    const { payload } = await createBackupHarness().payloads.create();
    expect(Object.keys(payload.assets)).toEqual(['logo']);
  });

  it('still backs up everything else when a signature file is gone', async () => {
    const { payload } = await createBackupHarness({ seed: withSignature('file:///gone.svg', null) }).payloads.create();
    expect(payload.assets.signature).toBeUndefined();
    expect(payload.tables.business[0].signatureUri).toBeNull();
  });

  it('accepts an SVG only as the signature: a file carrying an SVG stamp is rejected', async () => {
    const { payload } = await sourceWithImages().payloads.create();
    const crafted = buildBackupPayload(
      payload.tables,
      { ...payload.assets, stamp: { mimeType: 'image/svg+xml', base64: 'PHN2Zy8+' } },
      payload.appVersion,
      payload.createdAt,
    );

    expect(() => createBackupHarness().payloads.inspect(serializeBackupPayload(crafted))).toThrow(BackupValidationError);
  });

  it('never makes such a backup itself: an SVG stamp file is left out, so the backup still restores', async () => {
    const source = createBackupHarness({ seed: withSignature(null, STAMP_FILE) });
    source.assets.files.set(STAMP_FILE, { mimeType: 'image/svg+xml', base64: 'PHN2Zy8+' });
    const { payload, content } = await source.payloads.create();

    expect(payload.assets.stamp).toBeUndefined();
    expect(() => source.payloads.inspect(content)).not.toThrow();
  });
});

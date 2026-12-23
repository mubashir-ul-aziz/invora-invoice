import * as Print from 'expo-print';

import { PdfGenerationError } from '@/domain/pdf/pdfErrors';

import { ExpoPdfService } from '../ExpoPdfService';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn(), printAsync: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({ writeAsStringAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-mail-composer', () => ({ isAvailableAsync: jest.fn(), composeAsync: jest.fn() }));

const printToFileAsync = Print.printToFileAsync as jest.Mock;

/** BUG-12 — a missing or invalid print result is a typed failure, not a "Cannot destructure property 'uri'" crash. */
describe('ExpoPdfService.generatePdf', () => {
  it.each([
    ['no result at all', undefined],
    ['a result without a uri', { base64: null }],
    ['an empty uri', { uri: '' }],
  ])('rejects %s with PdfGenerationError', async (_label, result) => {
    printToFileAsync.mockResolvedValueOnce(result);
    await expect(new ExpoPdfService().generatePdf('<html></html>')).rejects.toBeInstanceOf(PdfGenerationError);
  });

  it('returns the file uri for a normal result', async () => {
    printToFileAsync.mockResolvedValueOnce({ uri: 'file://invoice.pdf' });
    await expect(new ExpoPdfService().generatePdf('<html></html>')).resolves.toBe('file://invoice.pdf');
  });

  it("prints at a fixed text zoom, so the phone's font size setting never changes the PDF", async () => {
    printToFileAsync.mockResolvedValueOnce({ uri: 'file://invoice.pdf' });
    await new ExpoPdfService().generatePdf('<html></html>');
    expect(printToFileAsync).toHaveBeenLastCalledWith(expect.objectContaining({ textZoom: 100 }));
  });
});

/** "Powered by Metriqo" footer: the stamped file links every page to EXPO_PUBLIC_PLAY_STORE_URL. */
describe('ExpoPdfService.generatePdf footer link', () => {
  const PLAY_URL = 'https://play.google.com/store/apps/details?id=example.app';
  const original = process.env.EXPO_PUBLIC_PLAY_STORE_URL;
  afterEach(() => {
    process.env.EXPO_PUBLIC_PLAY_STORE_URL = original;
  });

  async function printedPdf(pages: number): Promise<string> {
    const { PDFDocument } = jest.requireActual<typeof import('pdf-lib')>('pdf-lib');
    const doc = await PDFDocument.create();
    for (let i = 0; i < pages; i += 1) doc.addPage([595.28, 841.89]);
    return doc.saveAsBase64();
  }

  async function writtenLinkUris(): Promise<string[][]> {
    const { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } = jest.requireActual<typeof import('pdf-lib')>('pdf-lib');
    const FileSystem = jest.requireMock<{ writeAsStringAsync: jest.Mock }>('expo-file-system/legacy');
    const written = FileSystem.writeAsStringAsync.mock.calls.at(-1)?.[1] as string;
    const doc = await PDFDocument.load(written);
    return doc.getPages().map((page) => {
      const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
      return (annots?.asArray() ?? []).map((ref) =>
        doc.context.lookup(ref, PDFDict).lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('URI'), PDFString).decodeText(),
      );
    });
  }

  it('links the footer on every page to the configured Play Store URL', async () => {
    process.env.EXPO_PUBLIC_PLAY_STORE_URL = PLAY_URL;
    printToFileAsync.mockResolvedValueOnce({ uri: 'file://invoice.pdf', base64: await printedPdf(3) });
    await new ExpoPdfService().generatePdf('<html></html>');
    expect(await writtenLinkUris()).toEqual([[PLAY_URL], [PLAY_URL], [PLAY_URL]]);
  });

  it('keeps the footer unlinked while no Play Store URL is configured', async () => {
    delete process.env.EXPO_PUBLIC_PLAY_STORE_URL;
    printToFileAsync.mockResolvedValueOnce({ uri: 'file://invoice.pdf', base64: await printedPdf(2) });
    await new ExpoPdfService().generatePdf('<html></html>');
    expect(await writtenLinkUris()).toEqual([[], []]);
  });
});

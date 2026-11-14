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
});

import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';

import { ExpoPdfService } from '../ExpoPdfService';

jest.mock('expo-print', () => ({ printToFileAsync: jest.fn(), printAsync: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  writeAsStringAsync: jest.fn(),
  makeDirectoryAsync: jest.fn(),
  deleteAsync: jest.fn(),
  copyAsync: jest.fn(),
}));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock('expo-mail-composer', () => ({ isAvailableAsync: jest.fn(), composeAsync: jest.fn() }));

const printToFileAsync = Print.printToFileAsync as jest.Mock;
const copyAsync = FileSystem.copyAsync as jest.Mock;

/** Step 8: a shared invoice PDF is named after the invoice, not the print engine's random cache name. */
describe('ExpoPdfService.generatePdf file name', () => {
  beforeEach(() => jest.clearAllMocks());

  it('copies the PDF to <cache>/invoice-pdfs/<fileName> and returns that uri', async () => {
    printToFileAsync.mockResolvedValueOnce({ uri: 'file:///cache/Print/3f2a9c.pdf' });
    const uri = await new ExpoPdfService().generatePdf('<html></html>', { fileName: 'INV-483920-12.pdf' });

    expect(uri).toBe('file:///cache/invoice-pdfs/INV-483920-12.pdf');
    expect(FileSystem.makeDirectoryAsync).toHaveBeenCalledWith('file:///cache/invoice-pdfs/', { intermediates: true });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('file:///cache/invoice-pdfs/INV-483920-12.pdf', { idempotent: true });
    expect(copyAsync).toHaveBeenCalledWith({ from: 'file:///cache/Print/3f2a9c.pdf', to: 'file:///cache/invoice-pdfs/INV-483920-12.pdf' });
  });

  it('keeps the generated file when naming fails, so sharing still works', async () => {
    printToFileAsync.mockResolvedValueOnce({ uri: 'file:///cache/Print/3f2a9c.pdf' });
    copyAsync.mockRejectedValueOnce(new Error('disk full'));
    const uri = await new ExpoPdfService().generatePdf('<html></html>', { fileName: 'INV-1.pdf' });
    expect(uri).toBe('file:///cache/Print/3f2a9c.pdf');
  });

  it('without a file name, returns the generated file untouched', async () => {
    printToFileAsync.mockResolvedValueOnce({ uri: 'file:///cache/Print/3f2a9c.pdf' });
    await expect(new ExpoPdfService().generatePdf('<html></html>')).resolves.toBe('file:///cache/Print/3f2a9c.pdf');
    expect(copyAsync).not.toHaveBeenCalled();
  });
});

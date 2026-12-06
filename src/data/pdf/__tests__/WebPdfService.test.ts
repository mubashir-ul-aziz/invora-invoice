import { PDF_UNAVAILABLE_ON_WEB_MESSAGE, PdfUnavailableError, WebPdfService } from '../WebPdfService';

describe('WebPdfService (H-03)', () => {
  const g = globalThis as unknown as { print?: () => void; window?: { print?: () => void } };
  let printSpy: jest.Mock;
  let hadWindow: boolean;

  beforeEach(() => {
    printSpy = jest.fn();
    hadWindow = 'window' in g && !!g.window;
    if (!hadWindow) g.window = {};
    g.window!.print = printSpy;
    g.print = printSpy;
  });

  afterEach(() => {
    if (!hadWindow) delete g.window;
    delete g.print;
  });

  it('never calls window.print, and every file action rejects with a clear message', async () => {
    const service = new WebPdfService();
    await expect(service.generatePdf()).rejects.toBeInstanceOf(PdfUnavailableError);
    await expect(service.previewPdf()).rejects.toThrow(PDF_UNAVAILABLE_ON_WEB_MESSAGE);
    await expect(service.sharePdf()).rejects.toBeInstanceOf(PdfUnavailableError);
    await expect(service.shareViaEmail()).rejects.toBeInstanceOf(PdfUnavailableError);
    await expect(service.isEmailAvailable()).resolves.toBe(false);
    expect(printSpy).not.toHaveBeenCalled();
  });

  it('reports why PDFs are unavailable so the UI can say so', () => {
    expect(new WebPdfService().unavailableReason).toBe(PDF_UNAVAILABLE_ON_WEB_MESSAGE);
  });
});

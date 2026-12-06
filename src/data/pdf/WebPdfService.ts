import type { PdfService } from './PdfService';

/** Shown on the web build wherever a PDF file would be created, shared or printed (H-03). */
export const PDF_UNAVAILABLE_ON_WEB_MESSAGE =
  'PDF files are available in the Metriqo mobile app. You can still review the invoice here.';

/** Thrown by every file-producing call on web, so nothing ever falls through to `window.print()`. */
export class PdfUnavailableError extends Error {
  constructor(message: string = PDF_UNAVAILABLE_ON_WEB_MESSAGE) {
    super(message);
    this.name = 'PdfUnavailableError';
  }
}

/**
 * The web build's `PdfService` (H-03). `expo-print`'s web `printToFileAsync` is just `window.print()` for the *app
 * page*: Chrome opened a print dialog for the whole app, the renderer blocked and the tab froze until a reload. Share
 * and file naming failed too (`navigator.share: Invalid URL`, no `expo-file-system` on web).
 *
 * So on web nothing is printed or written: `unavailableReason` tells the PDF store to show the in-app preview with a
 * clear "available in the mobile app" message instead of the share/print actions, and every file method rejects
 * with `PdfUnavailableError` — it never touches `window.print`.
 */
export class WebPdfService implements PdfService {
  readonly unavailableReason = PDF_UNAVAILABLE_ON_WEB_MESSAGE;

  async generatePdf(): Promise<string> {
    throw new PdfUnavailableError();
  }

  async previewPdf(): Promise<void> {
    throw new PdfUnavailableError();
  }

  async sharePdf(): Promise<void> {
    throw new PdfUnavailableError();
  }

  async isEmailAvailable(): Promise<boolean> {
    return false;
  }

  async shareViaEmail(): Promise<void> {
    throw new PdfUnavailableError();
  }
}

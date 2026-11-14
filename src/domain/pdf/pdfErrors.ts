/**
 * PDF failures shown to users vs. kept for developers (BUG-12). The preview
 * screen used to print the raw exception ("Cannot destructure property 'uri'
 * of … as it is undefined."); users now always get `PDF_GENERATION_FAILED_MESSAGE`
 * with a retry, and the technical detail only reaches development logs.
 */

/** Thrown when PDF generation returns no usable file (e.g. a missing or empty URI). */
export class PdfGenerationError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = 'PdfGenerationError';
  }
}

export const PDF_GENERATION_FAILED_MESSAGE =
  "We couldn't create this invoice's PDF. Your invoice is saved and unchanged — please try again.";

/** Rejects anything but a non-empty string, so a service that "succeeds" without a file is treated as the failure it is. */
export function assertPdfUri(uri: unknown): string {
  if (typeof uri !== 'string' || uri.trim() === '') {
    throw new PdfGenerationError('PDF generation returned no file.');
  }
  return uri;
}

const MAX_DIAGNOSTIC_LENGTH = 200;

/**
 * Development-only diagnostics (same `__DEV__` convention as the RevenueCat
 * adapter's `debugLog`). Logs just the error's type and a truncated message —
 * never the invoice, its HTML, or customer details — and nothing at all in a
 * release build.
 */
export function logPdfDiagnostic(context: string, error: unknown): void {
  if (!__DEV__) {
    return;
  }
  const summary =
    error instanceof Error ? `${error.name}: ${error.message}`.slice(0, MAX_DIAGNOSTIC_LENGTH) : typeof error;
  // eslint-disable-next-line no-console
  console.warn(`[PDF] ${context}`, summary);
}

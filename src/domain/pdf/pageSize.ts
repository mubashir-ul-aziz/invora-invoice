/**
 * Invoice PDF paper size (M-23). The business picks A4 or US Letter in Invoice Settings, or leaves it on
 * Automatic (`null`): US Letter in the countries that use it, A4 everywhere else.
 */
export type PdfPageSize = 'a4' | 'letter';

/** Page size in PostScript points (1/72 in) — what `printToFileAsync`'s width/height take. */
export const PDF_PAGE_DIMENSIONS: Record<PdfPageSize, { width: number; height: number }> = {
  a4: { width: 595, height: 842 },
  letter: { width: 612, height: 792 },
};

/** The CSS `@page { size }` keyword for each size. */
export const PDF_PAGE_CSS_SIZE: Record<PdfPageSize, string> = { a4: 'A4', letter: 'letter' };

export const PDF_PAGE_SIZE_OPTIONS: { value: PdfPageSize | null; label: string }[] = [
  { value: null, label: 'Automatic' },
  { value: 'a4', label: 'A4' },
  { value: 'letter', label: 'US Letter' },
];

/** Regions that use US Letter paper; everywhere else uses A4. */
const LETTER_REGIONS = new Set(['US', 'CA', 'MX', 'PR', 'PH', 'CL', 'CO', 'VE', 'GT', 'CR', 'PA', 'DO', 'SV', 'NI']);

/** The device's region code (e.g. "US" from "en-US"), or null when it can't be read. */
function deviceRegion(): string | null {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    const match = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(locale);
    return match ? match[1].toUpperCase() : null;
  } catch {
    return null;
  }
}

/** Automatic paper size for a region: Letter in Letter regions, A4 elsewhere (and when the region is unknown). */
export function defaultPdfPageSize(region: string | null = deviceRegion()): PdfPageSize {
  return region && LETTER_REGIONS.has(region.toUpperCase()) ? 'letter' : 'a4';
}

/** The size to print with: the business's choice, or the automatic one when it hasn't chosen. */
export function resolvePdfPageSize(setting: PdfPageSize | null | undefined, region?: string | null): PdfPageSize {
  if (setting === 'a4' || setting === 'letter') return setting;
  return region === undefined ? defaultPdfPageSize() : defaultPdfPageSize(region);
}

export function isPdfPageSize(value: unknown): value is PdfPageSize {
  return value === 'a4' || value === 'letter';
}

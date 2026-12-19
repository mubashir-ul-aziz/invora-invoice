import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import type { PdfTableColumn } from './itemColumns';
import type { PdfPageSize } from './pageSize';

/** CSS px per pt (the print engine lays the page out at 96 px per inch). */
const PX_PER_PT = 96 / 72;

/** Page width minus the body's 30px left and right margins (`renderInvoiceHtml`'s BASE_CSS). */
const CONTENT_WIDTH_PX: Record<PdfPageSize, number> = {
  a4: (210 / 25.4) * 96 - 60,
  letter: 8.5 * 96 - 60,
};

/** Font sizes the item table uses (BASE_CSS): body cells 9.5pt, headers and the note sub-line 9pt. */
const CELL_FONT_PX = 9.5 * PX_PER_PT;
const SMALL_FONT_PX = 9 * PX_PER_PT;

/** Left + right cell padding (6px each). */
const CELL_PADDING_PX = 12;

/**
 * Text is measured with approximate glyph widths, not a real font engine, so every estimate is padded: a little
 * too wide only costs the Item column a few px; too narrow would push a no-wrap amount over its cell's edge.
 */
const SAFETY_FACTOR = 1.12;

/** Bold header text is a bit wider than regular body text. */
const BOLD_FACTOR = 1.08;

/** Approximate advance width of one character, in em, wide enough for Arial, Helvetica and Georgia. */
function charWidthEm(char: string): number {
  if (/[0-9]/.test(char)) return 0.6;
  if (/[.,:;'!|il ]/.test(char)) return 0.3;
  if (char === '-') return 0.36;
  if (char === '—' || /[mwMW]/.test(char)) return 0.9;
  if (/[A-Z$€£¥₹#]/.test(char)) return 0.7;
  return 0.56;
}

/** Estimated rendered width of `text` at `fontPx`. */
export function estimateTextWidthPx(text: string, fontPx: number): number {
  let em = 0;
  for (const char of text) em += charWidthEm(char);
  return em * fontPx * SAFETY_FACTOR;
}

/** The width one column needs so its header and every value (and note) fit on one line, padding included. */
function neededWidthPx(column: PdfTableColumn, items: InvoiceItemSnapshot[], currency: string): number {
  let widest = estimateTextWidthPx(column.label, SMALL_FONT_PX) * BOLD_FACTOR;
  items.forEach((item, index) => {
    widest = Math.max(widest, estimateTextWidthPx(column.render(item, currency, index), CELL_FONT_PX));
    const note = column.renderNote?.(item);
    if (note) widest = Math.max(widest, estimateTextWidthPx(note, SMALL_FONT_PX));
  });
  return widest + CELL_PADDING_PX;
}

/**
 * Percentage width of every line-items column, summing to 100. #, Rate and Amount each get exactly the width their
 * header or longest value needs, whichever is wider — they never wrap (`white-space: nowrap`), so "$3,086.25" is
 * never split; the Item column takes all the remaining width, and its text wraps inside it.
 */
export function computeItemColumnWidths(
  columns: readonly PdfTableColumn[],
  items: InvoiceItemSnapshot[],
  currency: string,
  pageSize: PdfPageSize,
): number[] {
  const contentWidth = CONTENT_WIDTH_PX[pageSize];
  const shares = columns.map((column) =>
    column.key === 'itemName' ? 0 : neededWidthPx(column, items, currency) / contentWidth,
  );
  const itemShare = 1 - shares.reduce((sum, share) => sum + share, 0);
  return columns.map((column, index) => (column.key === 'itemName' ? itemShare : shares[index]) * 100);
}

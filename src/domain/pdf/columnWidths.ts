import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import type { PdfItemColumn } from './itemColumns';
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
 * too wide only costs the Item column a few px; too narrow would wrap an amount.
 */
const SAFETY_FACTOR = 1.12;

/** Bold header text is a bit wider than regular body text. */
const BOLD_FACTOR = 1.08;

/** The Item column never gets squeezed below this share of the table: it carries the name and description. */
const ITEM_COLUMN_MIN_SHARE = 0.22;

/** Free-text columns (SKU, Unit, a measurement formula) wrap rather than grow past this. */
const WRAPPING_COLUMN_MAX_PX = 110;

/** Approximate advance width of one character, in em, wide enough for Arial, Helvetica and Georgia. */
function charWidthEm(char: string): number {
  if (/[0-9]/.test(char)) return 0.6;
  if (/[.,:;'!|il ]/.test(char)) return 0.3;
  if (char === '-') return 0.36;
  if (char === '—' || /[mwMW]/.test(char)) return 0.9;
  if (/[A-Z$€£¥₹]/.test(char)) return 0.7;
  return 0.56;
}

/** Estimated rendered width of `text` at `fontPx`. */
export function estimateTextWidthPx(text: string, fontPx: number): number {
  let em = 0;
  for (const char of text) em += charWidthEm(char);
  return em * fontPx * SAFETY_FACTOR;
}

/** The width one column needs so its header and every value fit, padding included. */
function neededWidthPx(column: PdfItemColumn, items: InvoiceItemSnapshot[], currency: string): number {
  let widest = estimateTextWidthPx(column.label, SMALL_FONT_PX) * BOLD_FACTOR;
  for (const item of items) {
    widest = Math.max(widest, estimateTextWidthPx(column.render(item, currency), CELL_FONT_PX));
    const note = column.renderNote?.(item);
    if (note) widest = Math.max(widest, estimateTextWidthPx(note, SMALL_FONT_PX));
  }
  const needed = widest + CELL_PADDING_PX;
  return column.wraps ? Math.min(needed, WRAPPING_COLUMN_MAX_PX) : needed;
}

/**
 * Percentage width of every item-table column, summing to 100. Each column other than Item gets the width its
 * own longest value needs, so a large amount like "-$51,394,820.00" is never squeezed into a fixed slot and
 * drawn over its neighbour; the Item column takes all the remaining width. On an invoice with so many wide
 * columns that the Item column would drop below `ITEM_COLUMN_MIN_SHARE`, the other columns shrink in proportion,
 * and their values wrap inside their own cell (at a thousands separator first) rather than overlap.
 */
export function computeItemColumnWidths(
  columns: PdfItemColumn[],
  items: InvoiceItemSnapshot[],
  currency: string,
  pageSize: PdfPageSize,
): number[] {
  const contentWidth = CONTENT_WIDTH_PX[pageSize];
  const shares = columns.map((column) =>
    column.key === 'itemName' ? 0 : neededWidthPx(column, items, currency) / contentWidth,
  );
  const othersTotal = shares.reduce((sum, share) => sum + share, 0);
  const scale = othersTotal > 1 - ITEM_COLUMN_MIN_SHARE ? (1 - ITEM_COLUMN_MIN_SHARE) / othersTotal : 1;
  const itemShare = 1 - othersTotal * scale;
  return columns.map((column, index) => (column.key === 'itemName' ? itemShare : shares[index] * scale) * 100);
}

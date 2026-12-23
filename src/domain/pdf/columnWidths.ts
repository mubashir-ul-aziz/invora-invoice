import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';

import { getPdfFontSizes } from './fontSizes';
import type { PdfTableColumn } from './itemColumns';
import type { PdfPageSize } from './pageSize';

/** CSS px per pt (the print engine lays the page out at 96 px per inch). */
const PX_PER_PT = 96 / 72;

/** Page width minus the body's 30px left and right margins (`renderInvoiceHtml`'s baseCss). */
const CONTENT_WIDTH_PX: Record<PdfPageSize, number> = {
  a4: (210 / 25.4) * 96 - 60,
  letter: 8.5 * 96 - 60,
};

/** Left + right cell padding (6px each). */
const CELL_PADDING_PX = 12;

/**
 * Text is measured with approximate glyph widths, not a real font engine, so every estimate is padded: a little
 * too wide only costs the Item column a few px; too narrow would push a no-wrap amount over its cell's edge, or drop a
 * Rate's unit under its price. 1.12 proved too tight on Android's serif font (Classic): "$10.00 / m²" and
 * "$1.00 / hour" wrapped and "$458.00" touched the border, so it is 1.3.
 */
const SAFETY_FACTOR = 1.3;

/** Bold header text is wider than regular body text: at 1.08 the "Amount" header ran over the table's right border. */
const BOLD_FACTOR = 1.2;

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

/**
 * The most of the page a value with a unit ("$10.00 / m²") may widen its column to. A longer one keeps its value on
 * the first line and moves the unit under it, so a long unit name never squeezes the Item column.
 */
const MAX_WITH_UNIT_SHARE = 0.24;

/** The width one column needs so its header and every value (and note) fit on one line, padding included. */
function neededWidthPx(
  column: PdfTableColumn,
  items: InvoiceItemSnapshot[],
  currency: string,
  invoiceTypeId: InvoiceTypeId,
  contentWidth: number,
): number {
  // The sizes the item table prints at: body cells "medium", headers and the note sub-line "small".
  const fonts = getPdfFontSizes();
  const cellFontPx = fonts.medium * PX_PER_PT;
  const smallFontPx = fonts.small * PX_PER_PT;
  let widest = estimateTextWidthPx(column.label, smallFontPx) * BOLD_FACTOR;
  items.forEach((item, index) => {
    const value = column.render(item, currency, index);
    widest = Math.max(widest, estimateTextWidthPx(value, cellFontPx));
    const unit = column.renderUnit?.(item, invoiceTypeId);
    if (unit) {
      const withUnit = estimateTextWidthPx(`${value} ${unit}`, cellFontPx);
      widest = Math.max(widest, Math.min(withUnit, contentWidth * MAX_WITH_UNIT_SHARE - CELL_PADDING_PX));
    }
    const note = column.renderNote?.(item);
    if (note) widest = Math.max(widest, estimateTextWidthPx(note, smallFontPx));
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
  /** The invoice's pricing method — what a line saved without its own is priced by (see `rateUnit`). */
  invoiceTypeId: InvoiceTypeId = 'general',
): number[] {
  const contentWidth = CONTENT_WIDTH_PX[pageSize];
  const shares = columns.map((column) =>
    column.key === 'itemName' ? 0 : neededWidthPx(column, items, currency, invoiceTypeId, contentWidth) / contentWidth,
  );
  const itemShare = 1 - shares.reduce((sum, share) => sum + share, 0);
  return columns.map((column, index) => (column.key === 'itemName' ? itemShare : shares[index]) * 100);
}

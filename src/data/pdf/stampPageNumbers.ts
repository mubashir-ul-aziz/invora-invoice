import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/**
 * `expo-print` renders HTML with the platform's native web view and offers no
 * running footer, and the total page count isn't known until the PDF has been
 * laid out — so the page footer is stamped onto the finished PDF instead, in
 * the bottom strip every page keeps free (`PDF_FOOTER_RESERVE`, 28pt):
 *
 *   Powered by Metriqo                          INV-0042 · Page 1 of 3
 *
 * The invoice number is on every page, so a later page can still be matched to its invoice once printed.
 * Placement mirrors the invoice HTML's own styling (see `renderInvoiceHtml`):
 * both sides sit 30pt in from the page edge, matching the body's 30px
 * left/right margins, and share one baseline so neither can overlap the other
 * or the invoice content above the strip.
 */
const FONT_SIZE = 7.5;
const SIDE_OFFSET = 30;
const BOTTOM_OFFSET = 12;
const TEXT_COLOR = rgb(0x66 / 255, 0x66 / 255, 0x66 / 255);

/** "Powered by Metriqo": 8pt, "Powered by" in a subtle grey, "Metriqo" in the brand primary (#2563EB). */
const BRAND_FONT_SIZE = 8;
const BRAND_GREY = rgb(0x88 / 255, 0x88 / 255, 0x88 / 255);
const BRAND_PRIMARY = rgb(0x25 / 255, 0x63 / 255, 0xeb / 255);
const POWERED_BY = 'Powered by ';
const BRAND_NAME = 'Metriqo';

export interface StampPageFooterOptions {
  /**
   * Where a tap on "Powered by Metriqo" goes (the Google Play listing). Only an `http(s)://` URL becomes a
   * clickable link; when it's missing or invalid the footer text is still drawn, just not clickable.
   */
  footerLinkUrl?: string | null;
  /** Printed before the page number on every page ("INV-0042 · Page 1 of 3"). Missing or blank: just the page number. */
  invoiceNumber?: string | null;
}

/** The longest invoice number printed in full; a longer one is cut with "…" so it never runs into "Powered by". */
const MAX_INVOICE_NUMBER_WIDTH = 200;

/**
 * The invoice-number part of the footer, as the standard Helvetica font can draw it: null when there's no number,
 * or when it has characters that font can't encode (e.g. Arabic or emoji) — then the footer shows the page number
 * only, rather than failing to stamp the page at all.
 */
function footerInvoiceNumber(raw: string | null | undefined, font: PDFFont): string | null {
  const text = raw?.replace(/\s+/g, ' ').trim();
  if (!text) {
    return null;
  }
  try {
    if (font.widthOfTextAtSize(text, FONT_SIZE) <= MAX_INVOICE_NUMBER_WIDTH) {
      return text;
    }
    let cut = text;
    while (cut.length > 1 && font.widthOfTextAtSize(`${cut}...`, FONT_SIZE) > MAX_INVOICE_NUMBER_WIDTH) {
      cut = cut.slice(0, -1);
    }
    return `${cut}...`;
  } catch {
    return null;
  }
}

/** "INV-0042 · Page 1 of 3", or "Page 1 of 3" without an invoice number. */
export function footerPageLabel(invoiceNumber: string | null, page: number, total: number): string {
  const pageLabel = `Page ${page} of ${total}`;
  return invoiceNumber ? `${invoiceNumber} \u00b7 ${pageLabel}` : pageLabel;
}

/** A trimmed `http(s)://` URL, or null for anything empty, missing or not a web address. */
export function normalizeFooterLinkUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || !/^https?:\/\/\S+$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Takes a base64-encoded PDF and returns it (base64) with "Powered by Metriqo" at the bottom-left and
 * "<invoice number> · Page N of M" at the bottom-right of every page.
 */
export async function stampPageNumbers(pdfBase64: string, options: StampPageFooterOptions = {}): Promise<string> {
  const doc = await PDFDocument.load(pdfBase64);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const boldFont = await doc.embedFont(StandardFonts.HelveticaBold);
  const linkUrl = normalizeFooterLinkUrl(options.footerLinkUrl);
  const invoiceNumber = footerInvoiceNumber(options.invoiceNumber, font);
  const pages = doc.getPages();
  const total = pages.length;

  pages.forEach((page, index) => {
    // Honour a non-zero page origin (crop/media box offset) so the footer is always inside the visible page.
    const { x, y, width } = page.getMediaBox();
    const label = footerPageLabel(invoiceNumber, index + 1, total);
    page.drawText(label, {
      x: x + width - SIDE_OFFSET - font.widthOfTextAtSize(label, FONT_SIZE),
      y: y + BOTTOM_OFFSET,
      size: FONT_SIZE,
      font,
      color: TEXT_COLOR,
    });
    drawPoweredBy(doc, page, { x: x + SIDE_OFFSET, y: y + BOTTOM_OFFSET }, font, boldFont, linkUrl);
  });

  return doc.saveAsBase64();
}

function drawPoweredBy(
  doc: PDFDocument,
  page: PDFPage,
  origin: { x: number; y: number },
  font: PDFFont,
  boldFont: PDFFont,
  linkUrl: string | null,
): void {
  const size = BRAND_FONT_SIZE;
  page.drawText(POWERED_BY, { x: origin.x, y: origin.y, size, font, color: BRAND_GREY });
  const nameX = origin.x + font.widthOfTextAtSize(POWERED_BY, size);
  page.drawText(BRAND_NAME, { x: nameX, y: origin.y, size, font: boldFont, color: BRAND_PRIMARY });

  const textRight = nameX + boldFont.widthOfTextAtSize(BRAND_NAME, size);

  if (!linkUrl) {
    return;
  }
  // A real /Link annotation with a /URI action, covering the whole footer text (with a little padding so it's
  // easy to tap on a phone). Border [0 0 0] keeps readers from drawing a box around it.
  const descent = size * 0.22; // Helvetica's descender is ~0.21 em…
  const capTop = size * 0.72; // …and its cap height ~0.72 em.
  const rect = [origin.x - 1, origin.y - descent - 1.5, textRight + 1.5, origin.y + capTop + 2];
  const annotation = doc.context.register(
    doc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      F: 4, // Print
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(linkUrl) },
    }),
  );
  page.node.addAnnot(annotation);
}

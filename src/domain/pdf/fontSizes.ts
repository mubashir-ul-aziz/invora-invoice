/**
 * Every font size printed on the invoice PDF, in pt, for all three templates. Each can be changed with its
 * `EXPO_PUBLIC_PDF_FONT_SIZE_…` variable (see `.env.example`); unset or not a number = the default here, and a value
 * outside its limits becomes the nearest limit, so a typo can never make an invoice unreadable or break its columns.
 *
 * The sizes don't follow the phone's own font size setting: `ExpoPdfService` prints with a fixed text zoom.
 */
export interface PdfFontSizes {
  /** Dates, item names, invoice number, totals, signatory name. */
  body: number;
  /** Addresses, contacts, section titles, table headers, item details, How to Pay lines, Payment History. */
  small: number;
  /** Item table values, payment method names, Notes and Terms. */
  medium: number;
  customerName: number;
  businessName: number;
  /** The "INVOICE" title; null = each template's own size (Classic 18, Modern 17, Compact 16). */
  invoiceTitle: number | null;
  grandTotal: number;
  /** "Powered by", "Generated on" and the page number. */
  footer: number;
}

function readSize(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value = Number(raw?.trim() || NaN);
  return Number.isFinite(value) ? Math.min(Math.max(value, min), max) : fallback;
}

/** Literal `process.env.EXPO_PUBLIC_…` reads, so Expo inlines them at bundle time. */
export function getPdfFontSizes(): PdfFontSizes {
  const title = process.env.EXPO_PUBLIC_PDF_FONT_SIZE_INVOICE_TITLE;
  const titleSize = readSize(title, 0, 10, 30);
  return {
    body: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_BODY, 10, 6, 14),
    small: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_SMALL, 9, 6, 12),
    medium: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_MEDIUM, 9.5, 6, 14),
    customerName: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_CUSTOMER_NAME, 11, 8, 20),
    businessName: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_BUSINESS_NAME, 15, 8, 30),
    invoiceTitle: titleSize || null,
    grandTotal: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_GRAND_TOTAL, 12.5, 8, 20),
    footer: readSize(process.env.EXPO_PUBLIC_PDF_FONT_SIZE_FOOTER, 8, 6, 10),
  };
}

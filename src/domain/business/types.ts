import { INVOICE_TYPE_REGISTRY, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import type { PdfPageSize } from '@/domain/pdf/pageSize';

/**
 * Business / Company + Invoice Settings domain types (Phase 2). Both map to
 * the *same* underlying `business` row that Phase 1's `BusinessCard` reads —
 * no duplicate entity is introduced. `BusinessProfile` and `InvoiceSettings`
 * are two feature-shaped views over overlapping columns (invoice prefix,
 * next invoice number, and currency are edited from either screen, per the
 * product brief), exactly like `BusinessCard` is a third view over the same
 * row for the Digital Business Card screens.
 */

export type InvoiceTemplate = 'classic' | 'modern' | 'compact';

/**
 * The business's default Pricing Method — this module only stores the
 * *selection* (the "entry point" the brief asks for on Business Settings;
 * the Invoice Settings screen's chip-picker is a second entry point to the
 * exact same underlying `business.invoice_type` column, same convention as
 * `InvoiceTemplate` above). Re-exported from `domain/invoiceType`'s registry
 * — the single Pricing Method catalog — rather than declared again here, so
 * the two entry points can never drift apart on which methods exist.
 */
export type InvoiceType = InvoiceTypeId;

export interface BusinessProfile {
  id: string;
  businessName: string;
  /** Local file URI (e.g. from the image picker), or null when no logo is set. */
  logoUri: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  currency: string;
  /** Tax / VAT registration number. */
  taxId: string | null;
  /**
   * Bank account number, printed on the invoice PDF under the business website; null = not set. Optional: a save
   * that leaves it out keeps the stored value, so callers that don't show it can never clear it.
   */
  bankAccountNumber?: string | null;
  /**
   * The owner's signature and the company stamp printed at the end of invoice PDFs (`domain/business/signature.ts`):
   * image uris like `logoUri`; null = not set. Optional, like `bankAccountNumber`: a save that leaves one out keeps
   * the stored value.
   */
  signatureUri?: string | null;
  stampUri?: string | null;
  /** Printed under the signature line; null = not set. Same "left out = kept" rule. */
  signatoryName?: string | null;
  signatoryTitle?: string | null;
  /**
   * Unique 6-digit business id (e.g. `"483920"`), generated once when the
   * business row is first created and never reassigned afterwards — see
   * `generateBusinessCode()` in `lib/id.ts`. Repository-managed, like `id`;
   * never accepted from user input and not part of `BusinessProfileInput`,
   * so nothing in the app can change it once set. Shown as the "Business ID";
   * no longer part of new invoice numbers (`INV-01`, see
   * `formatNextInvoiceNumber` below), though older ones (`INV-483920-3`) contain it.
   */
  businessCode: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  updatedAt: string;
}

/**
 * Fields the Edit Business screen collects; id/businessCode/updatedAt are repository-managed. `nextInvoiceNumber`
 * is too (M-02): only `BusinessRepository.reserveNextInvoiceNumber()` ever writes it, so a form seeded from a stale
 * store can never move the counter backwards and re-issue a deleted invoice's number.
 */
export type BusinessProfileInput = Omit<BusinessProfile, 'id' | 'updatedAt' | 'businessCode' | 'nextInvoiceNumber'>;

export const EMPTY_BUSINESS_PROFILE_INPUT: BusinessProfileInput = {
  businessName: '',
  logoUri: null,
  address: null,
  phone: null,
  email: null,
  website: null,
  currency: 'USD',
  taxId: null,
  invoicePrefix: 'INV-',
};

export interface InvoiceSettings {
  /** Same repository-managed, immutable value as `BusinessProfile.businessCode` — shown here so this screen can display the invoice-number preview too. */
  businessCode: string;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  currency: string;
  /** Percentage (0–100); null means no default tax is applied to new invoices. */
  defaultTaxRate: number | null;
  /** Days until due; 0 = due on receipt; null means no default term is set. */
  defaultPaymentTermsDays: number | null;
  defaultInvoiceTemplate: InvoiceTemplate;
  /**
   * Invoice PDF paper size (M-23); null = Automatic (US Letter in Letter regions, A4 elsewhere — see
   * `domain/pdf/pageSize.ts`). Optional: a save that leaves it out keeps the stored choice.
   */
  pdfPageSize?: PdfPageSize | null;
  invoiceType: InvoiceType;
  updatedAt: string;
}

/** `nextInvoiceNumber` is repository-managed — see `BusinessProfileInput` (M-02). */
export type InvoiceSettingsInput = Omit<InvoiceSettings, 'updatedAt' | 'businessCode' | 'nextInvoiceNumber'>;

export const EMPTY_INVOICE_SETTINGS_INPUT: InvoiceSettingsInput = {
  invoicePrefix: 'INV-',
  currency: 'USD',
  defaultTaxRate: null,
  defaultPaymentTermsDays: null,
  defaultInvoiceTemplate: 'classic',
  invoiceType: 'general',
};

/**
 * `description` is only rendered by the dedicated Invoice Templates screen
 * (Phase 10) — `InvoiceSettingsScreen`'s chip-picker only reads `label`, so
 * adding it here doesn't touch that existing usage. Wording matches what
 * `renderInvoiceHtml()` (Phase 9) actually produces for each template, not
 * an aspirational description.
 */
export const INVOICE_TEMPLATE_OPTIONS: { value: InvoiceTemplate; label: string; description: string }[] = [
  {
    value: 'classic',
    label: 'Classic',
    description: 'A plain, bordered black-and-white layout.',
  },
  {
    value: 'modern',
    label: 'Modern',
    description: 'A colored header band with accent-colored totals.',
  },
  {
    value: 'compact',
    label: 'Compact',
    description: 'Tighter spacing and smaller text for a denser, shorter document.',
  },
];

export const INVOICE_TYPE_OPTIONS: { value: InvoiceType; label: string }[] = INVOICE_TYPE_REGISTRY.map(
  (def) => ({ value: def.id, label: def.label }),
);

export const PAYMENT_TERMS_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'No default' },
  { value: 0, label: 'Due on receipt' },
  { value: 7, label: 'Net 7' },
  { value: 15, label: 'Net 15' },
  { value: 30, label: 'Net 30' },
  { value: 45, label: 'Net 45' },
  { value: 60, label: 'Net 60' },
];

/**
 * The number of days a payment-terms text stands for — "Net 15" → 15, "Due on receipt" → 0 — or null when the
 * text isn't one of those (free-form terms). Used to keep a due date in step with the terms it shows (M-16).
 */
export function paymentTermsDaysFromText(terms: string | null | undefined): number | null {
  const text = (terms ?? '').trim().toLowerCase();
  if (!text) return null;
  const option = PAYMENT_TERMS_OPTIONS.find((o) => o.value != null && o.label.toLowerCase() === text);
  if (option) return option.value;
  const net = /^net\s*(\d{1,3})$/.exec(text);
  return net ? Number(net[1]) : null;
}

/** The sequence part is zero-padded to at least this many digits: 1 → "01", 99 → "99", 100 → "100" (no upper limit). */
export const INVOICE_NUMBER_MIN_DIGITS = 2;

/**
 * Formats an invoice number from the business's prefix and the sequential
 * number, e.g. `"INV-01"`, `"INV-02"` … `"INV-99"`, `"INV-100"`. The sequence
 * (`nextNumber`) advances 1, 2, 3, … via
 * `BusinessRepository.reserveNextInvoiceNumber()`. A prefix that ends in a
 * letter or digit (`"INV"`) gets a `-` separator so it still reads
 * `"INV-01"`; one that already ends in a separator (`"INV-"`, `"INV/"`) is
 * used as is. Used both to reserve the real number for a new invoice and to
 * render the read-only "next invoice number" previews.
 */
export function formatNextInvoiceNumber(prefix: string, nextNumber: number): string {
  const cleanPrefix = (prefix ?? '').trim();
  const separator = /[A-Za-z0-9]$/.test(cleanPrefix) ? '-' : '';
  const sequence = String(Math.max(1, Math.trunc(nextNumber))).padStart(INVOICE_NUMBER_MIN_DIGITS, '0');
  return `${cleanPrefix}${separator}${sequence}`;
}

/** The next invoice number as shown in read-only previews; always the same string `reserveNextInvoiceNumber` will issue. */
export function previewNextInvoiceNumber(prefix: string, nextNumber: number): string {
  return formatNextInvoiceNumber(prefix, nextNumber);
}

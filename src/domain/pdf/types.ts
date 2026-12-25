import type { PdfPageSize } from './pageSize';
import type { InvoiceTemplate } from '@/domain/business/types';
import type { InvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoicePaymentSummary } from '@/domain/payment/calculations';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { InvoiceTotals } from '@/domain/invoice/calculations';
import type { InvoicePaymentMethodDisplay } from '@/domain/paymentMethod/invoiceDisplay';

export type { InvoiceTemplate };

/** One recorded payment, as the invoice PDF's Payment History table shows it — narrowed from `Payment` (method pre-resolved to its display label). */
export interface InvoicePdfPayment {
  /** ISO calendar date, `YYYY-MM-DD`. */
  paymentDate: string;
  /** e.g. "Cash" / "Bank transfer" — from `PAYMENT_METHOD_LABELS`. */
  methodLabel: string;
  reference: string | null;
  amount: number;
}

/** The Business fields an invoice PDF actually shows — a narrow view over `BusinessProfile`, not a duplicate entity. */
export interface InvoicePdfBusiness {
  businessName: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  taxId: string | null;
}

/**
 * One payment method in the "How to Pay" section below the totals: the invoice's frozen copy
 * (`InvoicePaymentMethodSnapshot`), or for an invoice saved before payment methods existed, its legacy bank account.
 */
/** One method in the "How to Pay" box: the same shape Invoice Detail shows (`domain/paymentMethod/invoiceDisplay`). */
export type InvoicePdfPaymentMethod = InvoicePaymentMethodDisplay;

/** The signature block at the end of the invoice (`domain/business/signature.ts`). */
export interface InvoicePdfSignature {
  /** Base64 `data:` URI, pre-resolved like `logoDataUri`; an SVG for a drawn signature. Null = no signature image. */
  signatureDataUri: string | null;
  /** Base64 `data:` URI of the company stamp; null = no stamp. */
  stampDataUri: string | null;
  /** Printed under the signature line; null = not set. */
  name: string | null;
  title: string | null;
}

/** The Customer fields an invoice PDF actually shows — a narrow view over `Customer`. */
export interface InvoicePdfCustomer {
  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
}

/**
 * Everything one rendered invoice PDF needs, already assembled — see
 * `buildInvoicePdfData()`. Built from the invoice's own frozen
 * `InvoiceItemSnapshot[]` (never re-read from the live `Item`/`Customer`
 * catalog rows), per `MVP_BUILD_PLAN.md` §6.2's snapshot rule.
 */
export interface InvoicePdfData {
  template: InvoiceTemplate;
  business: InvoicePdfBusiness;
  /** Base64 `data:` URI for the logo, or null when there's no logo or it couldn't be read. Pre-resolved so rendering never depends on a `file://` path being reachable from the print engine. */
  logoDataUri: string | null;
  customer: InvoicePdfCustomer;
  /** Where Email PDF sends it: the customer's current address, never printed. It can differ from `customer.email`, which is frozen with the invoice. */
  recipientEmail: string | null;
  invoiceNumber: string;
  /** Printed beside the invoice number to mark a document that isn't a real invoice (`domain/exampleInvoice`). Absent on every real one. */
  invoiceFlag?: string;
  /** ISO calendar date, `YYYY-MM-DD`. */
  issueDate: string;
  /** ISO calendar date, `YYYY-MM-DD`, or null. */
  dueDate: string | null;
  notes: string | null;
  terms: string | null;
  currency: string;
  /** Which columns apply to this invoice's line items (General/Quantity/Weight/Dimension/Custom) — see `resolveInvoiceFieldConfig`. Weight/Length/Width/Height columns are only rendered when they're part of this config, per the "when applicable" requirement. */
  fieldConfig: InvoiceFieldConfig;
  items: InvoiceItemSnapshot[];
  totals: InvoiceTotals;
  payment: InvoicePaymentSummary;
  /** Every payment recorded against this invoice, oldest first — the Payment History table. Empty when nothing's been recorded yet. */
  payments: InvoicePdfPayment[];
  /** e.g. "Paid" / "Partial" / "Unpaid" / "Overdue" — from `domain/invoice/status.ts`'s `INVOICE_STATUS_LABELS`. */
  statusLabel: string;
  /** Paper size the document is laid out for (M-23). Absent = A4. */
  pageSize?: PdfPageSize;
  /** Signature and/or stamp, printed after Notes/Terms. Absent or null = the invoice has neither. */
  signature?: InvoicePdfSignature | null;
  /**
   * The "How to Pay" section, below the totals: up to three methods, in order. Absent or empty = no box, and the
   * totals stand alone on the right as before.
   */
  paymentMethods?: InvoicePdfPaymentMethod[];
}

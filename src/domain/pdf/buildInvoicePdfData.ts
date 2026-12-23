import type { PdfPageSize } from './pageSize';
import type { BusinessProfile, InvoiceTemplate } from '@/domain/business/types';
import type { Customer } from '@/domain/customer/types';
import type { InvoiceTotals } from '@/domain/invoice/calculations';
import type { Invoice } from '@/domain/invoice/types';
import { INVOICE_STATUS_LABELS } from '@/domain/invoice/status';
import type { InvoiceStatus } from '@/domain/invoice/types';
import type { InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { summarizeInvoicePayments } from '@/domain/payment/calculations';
import { PAYMENT_METHOD_LABELS } from '@/domain/payment/types';
import type { Payment } from '@/domain/payment/types';
import { capitalizeWords } from '@/domain/shared/capitalizeWords';

import { invoicePaymentMethodsToShow } from '@/domain/paymentMethod/invoiceDisplay';

import type { InvoicePdfData, InvoicePdfPaymentMethod, InvoicePdfSignature } from './types';

export interface BuildInvoicePdfDataArgs {
  template: InvoiceTemplate;
  /** Paper size (M-23) — the business's choice, already resolved from Automatic. */
  pageSize?: PdfPageSize;
  invoice: Invoice;
  totals: InvoiceTotals;
  status: InvoiceStatus;
  /** Every payment recorded against this invoice — summed here via the centralized `summarizeInvoicePayments`, never re-derived. */
  payments: Payment[];
  /** Null when the business profile hasn't been set up yet — every field renders blank rather than the screen failing to build a PDF at all. */
  business: BusinessProfile | null;
  /** Null when the customer contact was since deleted — falls back to the invoice's own name snapshot (see `customerFromInvoiceSnapshot` precedent in `InvoiceDetailScreen`). */
  customer: Customer | null;
  fieldConfig: InvoiceFieldConfig;
  /** Pre-resolved via `resolveLogoDataUri()` — null when there's no logo or it couldn't be read (offline-safe: never blocks PDF generation). */
  logoDataUri: string | null;
  /** Pre-resolved like `logoDataUri` — the signature and stamp the invoice was issued with (else the current ones). */
  signatureDataUri?: string | null;
  stampDataUri?: string | null;
}

/** A frozen snapshot value, unless the snapshot predates the field (absent), in which case the current value. */
function frozenOrCurrent(frozen: string | null | undefined, current: string | null | undefined): string | null {
  return (frozen !== undefined ? frozen : current) || null;
}

function buildSignature(args: BuildInvoicePdfDataArgs): InvoicePdfSignature | null {
  const signatureDataUri = args.signatureDataUri ?? null;
  const stampDataUri = args.stampDataUri ?? null;
  if (!signatureDataUri && !stampDataUri) {
    return null;
  }
  const snapshot = args.invoice.businessSnapshot;
  return {
    signatureDataUri,
    stampDataUri,
    name: frozenOrCurrent(snapshot ? snapshot.signatoryName : undefined, args.business?.signatoryName),
    title: frozenOrCurrent(snapshot ? snapshot.signatoryTitle : undefined, args.business?.signatoryTitle),
  };
}

/**
 * The one place an `InvoicePdfData` bundle is assembled — a pure function so
 * every template-rendering path (and its tests) works from the exact same
 * data shape, and so template rendering itself never has to reach back into
 * a repository. Per `MVP_BUILD_PLAN.md`'s snapshot rule, `invoice.items` (the
 * frozen `InvoiceItemSnapshot[]`) is used as-is — this never re-reads the
 * live `Item` catalog.
 */
export function buildInvoicePdfData(args: BuildInvoicePdfDataArgs): InvoicePdfData {
  const { invoice, customer } = args;
  // What the invoice was issued with. The live records only fill in for invoices with no snapshot yet.
  const seller = invoice.businessSnapshot ?? args.business;
  const buyer = invoice.customerSnapshot ?? customer;

  return {
    template: args.template,
    pageSize: args.pageSize,
    business: {
      // Business/customer names and addresses and item names are title-cased for print only (`capitalizeWords`);
      // the stored values, forms and app screens keep exactly what the user typed.
      businessName: capitalizeWords(seller?.businessName) || 'Your Business',
      address: capitalizeWords(seller?.address ?? null),
      phone: seller?.phone ?? null,
      email: seller?.email ?? null,
      website: seller?.website ?? null,
      taxId: seller?.taxId ?? null,
    },
    logoDataUri: args.logoDataUri,
    customer: {
      name: capitalizeWords(buyer?.name || invoice.customerName),
      phone: buyer?.phone ?? null,
      email: buyer?.email ?? null,
      website: buyer?.website ?? null,
      address: capitalizeWords(buyer?.address ?? null),
    },
    recipientEmail: customer?.email ?? buyer?.email ?? null,
    invoiceNumber: invoice.invoiceNumber,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    notes: invoice.notes,
    terms: invoice.terms,
    // The invoice's own saved currency; the business's only for invoices saved before `Invoice.currency` existed.
    currency: invoice.currency || args.business?.currency || 'USD',
    fieldConfig: args.fieldConfig,
    items: invoice.items.map((item) => ({ ...item, itemName: capitalizeWords(item.itemName) })),
    totals: args.totals,
    payment: summarizeInvoicePayments(args.totals.grandTotal, args.payments),
    payments: [...args.payments]
      .sort((a, b) => a.paymentDate.localeCompare(b.paymentDate) || a.createdAt.localeCompare(b.createdAt))
      .map((payment) => ({
        paymentDate: payment.paymentDate,
        methodLabel: PAYMENT_METHOD_LABELS[payment.method],
        reference: payment.reference,
        amount: payment.amount,
      })),
    statusLabel: INVOICE_STATUS_LABELS[args.status],
    ...withSignature(buildSignature(args)),
    ...withPaymentMethods(buildPaymentMethods(args)),
  };
}

/**
 * The "How to Pay" box. An invoice with frozen payment methods shows exactly those (kept after it is paid). One
 * saved before payment methods existed (`paymentMethods` null/absent) shows the business's legacy bank account
 * number instead, from the current profile, as it always did.
 */
function buildPaymentMethods(args: BuildInvoicePdfDataArgs): InvoicePdfPaymentMethod[] {
  return invoicePaymentMethodsToShow(args.invoice.paymentMethods, args.business?.bankAccountNumber);
}

/** Only an invoice with something to show carries the key, so every other invoice's data is unchanged. */
function withPaymentMethods(paymentMethods: InvoicePdfPaymentMethod[]): Pick<InvoicePdfData, 'paymentMethods'> {
  return paymentMethods.length ? { paymentMethods } : {};
}

/** Only an invoice with a signature or stamp carries the key, so every other invoice's data is unchanged. */
function withSignature(signature: InvoicePdfSignature | null): Pick<InvoicePdfData, 'signature'> {
  return signature ? { signature } : {};
}

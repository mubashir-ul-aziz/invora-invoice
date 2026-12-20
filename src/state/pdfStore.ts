import { resolvePdfPageSize, type PdfPageSize } from '@/domain/pdf/pageSize';
import { create } from 'zustand';

import type { BusinessRepository } from '@/data/business/BusinessRepository';
import {
  getBusinessRepository,
  getCustomerRepository,
  getInvoiceRepository,
  getPaymentRepository,
  getPdfService,
} from '@/data/container';
import type { CustomerRepository } from '@/data/customer/CustomerRepository';
import type { InvoiceRepository } from '@/data/invoice/InvoiceRepository';
import type { PaymentRepository } from '@/data/payment/PaymentRepository';
import type { PdfService } from '@/data/pdf/PdfService';
import type { InvoiceTemplate } from '@/domain/business/types';
import { sumInvoiceTotals } from '@/domain/invoice/calculations';
import { computeInvoiceStatus } from '@/domain/invoice/status';
import type { Invoice } from '@/domain/invoice/types';
import { existingInvoiceCustomFieldKeys, resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import { sumPayments } from '@/domain/payment/calculations';
import { buildInvoicePdfData } from '@/domain/pdf/buildInvoicePdfData';
import { invoicePdfFileName } from '@/domain/pdf/fileName';
import { assertPdfUri, logPdfDiagnostic, PDF_GENERATION_FAILED_MESSAGE } from '@/domain/pdf/pdfErrors';
import { renderInvoiceHtml } from '@/domain/pdf/renderInvoiceHtml';
import type { InvoicePdfData } from '@/domain/pdf/types';
import { resolveLogoDataUri } from '@/lib/fileToDataUri';

export type PdfStatus = 'idle' | 'loading' | 'ready' | 'error' | 'not-found';

interface PdfState {
  status: PdfStatus;
  /** A user-facing message only (`PDF_GENERATION_FAILED_MESSAGE`) — never the raw exception, which goes to `logPdfDiagnostic` (BUG-12). */
  error: string | null;
  invoice: Invoice | null;
  data: InvoicePdfData | null;
  pdfUri: string | null;
  /**
   * Set when this platform can't create PDF files (web, H-03): the invoice preview (`data`) is still shown, with this
   * message in place of the share/print actions, and no file is ever generated.
   */
  pdfUnavailableMessage: string | null;
  /** Loads everything an invoice's PDF needs and generates the initial file. `template` defaults to the business's own default invoice template. */
  loadForInvoice: (invoiceId: string, template?: InvoiceTemplate) => Promise<void>;
  /** Switches templates for the currently loaded invoice and regenerates the PDF file — the Preview screen's template picker. */
  setTemplate: (template: InvoiceTemplate) => Promise<void>;
  /** Repeats the last load/template switch that failed — the error state's "Try again". */
  retry: () => Promise<void>;
  /** Opens the OS's native print/preview UI for the generated PDF — see `PdfService.previewPdf`. */
  previewPdf: () => Promise<void>;
  /** Opens the native share sheet for the generated PDF file (WhatsApp/Mail/Drive/etc. as OS-provided targets). */
  sharePdf: () => Promise<void>;
  isEmailAvailable: () => Promise<boolean>;
  /** Opens the native email composer with the PDF attached. */
  shareViaEmail: () => Promise<void>;
}

interface PdfStoreDeps {
  invoiceRepository: InvoiceRepository;
  customerRepository: CustomerRepository;
  businessRepository: BusinessRepository;
  paymentRepository: PaymentRepository;
  pdfService: PdfService;
  /** Injectable so tests never touch `expo-file-system`; defaults to the real reader. */
  resolveLogo: (logoUri: string | null) => Promise<string | null>;
}

/**
 * The logo, signature or stamp the invoice was issued with. They are stored
 * as device files, so if that file is gone (or it came from a backup, which
 * holds no device paths) the current one is used rather than none at all.
 * Frozen `null` means the invoice was issued without one.
 */
async function resolveInvoiceImage(
  deps: PdfStoreDeps,
  frozen: string | null | undefined,
  currentUri: string | null,
): Promise<string | null> {
  if (frozen === null) {
    return null;
  }
  return (frozen ? await deps.resolveLogo(frozen) : null) ?? deps.resolveLogo(currentUri);
}

async function buildData(
  deps: PdfStoreDeps,
  invoice: Invoice,
  template: InvoiceTemplate,
  pageSize: PdfPageSize,
): Promise<InvoicePdfData> {
  const [business, customer, payments, invoiceTypeSelection] = await Promise.all([
    deps.businessRepository.getProfile(),
    deps.customerRepository.getById(invoice.customerId),
    deps.paymentRepository.listByInvoice(invoice.id),
    deps.businessRepository.getInvoiceTypeSelection(),
  ]);

  const totals = sumInvoiceTotals(invoice.items);
  const amountPaid = sumPayments(payments);
  const status = computeInvoiceStatus({
    grandTotal: totals.grandTotal,
    amountPaid,
    dueDate: invoice.dueDate,
    cancelledAt: invoice.cancelledAt,
  });
  const fieldConfig = resolveInvoiceFieldConfig({
    invoiceTypeId: invoice.invoiceTypeId,
    customFieldKeys: existingInvoiceCustomFieldKeys(invoice.customFieldKeys, invoiceTypeSelection),
  });
  const snapshot = invoice.businessSnapshot;
  const [logoDataUri, signatureDataUri, stampDataUri] = await Promise.all([
    resolveInvoiceImage(deps, snapshot?.logoUri, business?.logoUri ?? null),
    resolveInvoiceImage(deps, snapshot?.signatureUri, business?.signatureUri ?? null),
    resolveInvoiceImage(deps, snapshot?.stampUri, business?.stampUri ?? null),
  ]);

  return buildInvoicePdfData({
    template,
    pageSize,
    invoice,
    totals,
    status,
    payments,
    business,
    customer,
    fieldConfig,
    logoDataUri,
    signatureDataUri,
    stampDataUri,
  });
}

/**
 * Dependencies are resolved lazily (not at module-eval time) so tests can
 * swap every repository/service via `createPdfStore` before anything touches
 * the database or a native module — same pattern as every other store in
 * this codebase.
 */
export function createPdfStore(overrides: Partial<PdfStoreDeps> = {}) {
  const deps: PdfStoreDeps = {
    invoiceRepository: getInvoiceRepository(),
    customerRepository: getCustomerRepository(),
    businessRepository: getBusinessRepository(),
    paymentRepository: getPaymentRepository(),
    pdfService: getPdfService(),
    resolveLogo: resolveLogoDataUri,
    ...overrides,
  };

  /** What to repeat on `retry()`: the last invoice and template requested. */
  let lastRequest: { invoiceId: string; template?: InvoiceTemplate } | null = null;

  const fail = (context: string, err: unknown) => {
    logPdfDiagnostic(context, err);
    return { status: 'error' as const, error: PDF_GENERATION_FAILED_MESSAGE };
  };

  return create<PdfState>((set, get) => ({
    status: 'idle',
    error: null,
    invoice: null,
    data: null,
    pdfUri: null,
    pdfUnavailableMessage: deps.pdfService.unavailableReason ?? null,

    loadForInvoice: async (invoiceId, template) => {
      lastRequest = { invoiceId, template };
      set({ status: 'loading', error: null, invoice: null, data: null, pdfUri: null });
      try {
        const invoice = await deps.invoiceRepository.getById(invoiceId);
        if (!invoice) {
          set({ status: 'not-found' });
          return;
        }
        const settings = await deps.businessRepository.getInvoiceSettings();
        const resolvedTemplate = template ?? settings?.defaultInvoiceTemplate ?? 'classic';
        // A4 or US Letter (M-23): the business's choice, or Automatic by region.
        const pageSize = resolvePdfPageSize(settings?.pdfPageSize);
        const data = await buildData(deps, invoice, resolvedTemplate, pageSize);
        if (deps.pdfService.unavailableReason) {
          set({ invoice, data, pdfUri: null, status: 'ready' });
          return;
        }
        const pdfUri = assertPdfUri(
          await deps.pdfService.generatePdf(renderInvoiceHtml(data), {
            fileName: invoicePdfFileName(invoice.invoiceNumber),
            pageSize,
            invoiceNumber: invoice.invoiceNumber,
          }),
        );
        set({ invoice, data, pdfUri, status: 'ready' });
      } catch (err) {
        set(fail('generating the invoice PDF failed', err));
      }
    },

    setTemplate: async (template) => {
      const { invoice } = get();
      if (!invoice) {
        return;
      }
      lastRequest = { invoiceId: invoice.id, template };
      set({ status: 'loading', error: null });
      try {
        const pageSize = get().data?.pageSize ?? resolvePdfPageSize(null);
        const data = await buildData(deps, invoice, template, pageSize);
        if (deps.pdfService.unavailableReason) {
          set({ data, pdfUri: null, status: 'ready' });
          return;
        }
        const pdfUri = assertPdfUri(
          await deps.pdfService.generatePdf(renderInvoiceHtml(data), {
            fileName: invoicePdfFileName(invoice.invoiceNumber),
            pageSize,
            invoiceNumber: invoice.invoiceNumber,
          }),
        );
        set({ data, pdfUri, status: 'ready' });
      } catch (err) {
        set(fail('regenerating the invoice PDF with a new template failed', err));
      }
    },

    retry: async () => {
      if (lastRequest) {
        await get().loadForInvoice(lastRequest.invoiceId, lastRequest.template);
      }
    },

    previewPdf: async () => {
      const { pdfUri } = get();
      if (!pdfUri) return;
      await deps.pdfService.previewPdf(pdfUri);
    },

    sharePdf: async () => {
      const { pdfUri, invoice } = get();
      if (!pdfUri) return;
      await deps.pdfService.sharePdf(pdfUri, { dialogTitle: invoice?.invoiceNumber });
    },

    isEmailAvailable: async () => deps.pdfService.isEmailAvailable(),

    shareViaEmail: async () => {
      const { pdfUri, invoice, data } = get();
      if (!pdfUri || !invoice || !data) return;
      await deps.pdfService.shareViaEmail(pdfUri, {
        subject: `Invoice ${invoice.invoiceNumber}`,
        body: `Please find invoice ${invoice.invoiceNumber} attached.`,
        recipients: data.recipientEmail ? [data.recipientEmail] : undefined,
      });
    },
  }));
}

/** App-wide singleton store, wired to the real repositories/services. */
export const usePdfStore = createPdfStore();

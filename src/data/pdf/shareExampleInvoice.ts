import { getBusinessRepository, getPdfService } from '@/data/container';
import type { ExampleInvoice } from '@/domain/exampleInvoice/exampleInvoices';
import { invoicePdfFileName } from '@/domain/pdf/fileName';
import { generatedOnLabel } from '@/domain/pdf/generatedAt';
import { resolvePdfPageSize, type PdfPageSize } from '@/domain/pdf/pageSize';
import { assertPdfUri } from '@/domain/pdf/pdfErrors';
import { renderInvoiceHtml } from '@/domain/pdf/renderInvoiceHtml';

import type { PdfService } from './PdfService';

interface ShareExampleInvoiceDeps {
  pdfService: PdfService;
  /** The business's paper size choice (null = Automatic). */
  getPageSizeSetting: () => Promise<PdfPageSize | null | undefined>;
  now: () => Date;
}

/**
 * Makes an example invoice's PDF and opens the share sheet. The flag goes everywhere the invoice number does (the
 * header, every page's footer, the file name), so a shared copy is never mistaken for a real invoice. It doesn't
 * count toward the Rate Metriqo prompt, which is about sharing real invoices.
 */
export async function shareExampleInvoice(example: ExampleInvoice, overrides: Partial<ShareExampleInvoiceDeps> = {}): Promise<void> {
  const deps: ShareExampleInvoiceDeps = {
    pdfService: getPdfService(),
    getPageSizeSetting: async () => (await getBusinessRepository().getInvoiceSettings())?.pdfPageSize,
    now: () => new Date(),
    ...overrides,
  };
  // The paper size is a preference: failing to read it must not stop the share.
  const pageSize = resolvePdfPageSize(await deps.getPageSizeSetting().catch(() => null));
  const { invoiceNumber, invoiceFlag } = example.data;
  const label = [invoiceNumber, invoiceFlag].filter(Boolean).join(' ');
  const uri = assertPdfUri(
    await deps.pdfService.generatePdf(renderInvoiceHtml({ ...example.data, pageSize }), {
      fileName: invoicePdfFileName(label),
      pageSize,
      invoiceNumber: label,
      generatedOn: generatedOnLabel(deps.now()),
    }),
  );
  await deps.pdfService.sharePdf(uri, { dialogTitle: label });
}

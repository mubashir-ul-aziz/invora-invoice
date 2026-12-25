import { getExampleInvoice } from '@/domain/exampleInvoice/exampleInvoices';

import { FakePdfService } from '../FakePdfService';
import { shareExampleInvoice } from '../shareExampleInvoice';

const example = getExampleInvoice('area', { today: '2026-12-26' })!;
const now = () => new Date(2026, 11, 26, 9, 5);

describe('shareExampleInvoice', () => {
  it('shares one PDF with the flag in the page, the footer and the file name', async () => {
    const pdfService = new FakePdfService();
    await shareExampleInvoice(example, { pdfService, getPageSizeSetting: async () => 'letter', now });

    expect(pdfService.generatedHtml[0]).toContain('class="invoice-flag">Example Invoice<');
    expect(pdfService.generatedInvoiceNumbers).toEqual(['INV-05 Example Invoice']);
    expect(pdfService.generatedFileNames).toEqual(['INV-05-Example-Invoice.pdf']);
    expect(pdfService.generatedPageSizes).toEqual(['letter']);
    expect(pdfService.sharedPdfCalls).toHaveLength(1);
  });

  it('still shares when the paper size setting cannot be read', async () => {
    const pdfService = new FakePdfService();
    await shareExampleInvoice(example, { pdfService, getPageSizeSetting: () => Promise.reject(new Error('db')), now });
    expect(pdfService.sharedPdfCalls).toHaveLength(1);
  });
});

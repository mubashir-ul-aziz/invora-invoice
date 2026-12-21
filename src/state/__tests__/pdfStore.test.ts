import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { FakePdfService } from '@/data/pdf/FakePdfService';
import { PDF_UNAVAILABLE_ON_WEB_MESSAGE, WebPdfService } from '@/data/pdf/WebPdfService';
import type { Customer } from '@/domain/customer/types';
import type { Invoice } from '@/domain/invoice/types';
import type { Payment } from '@/domain/payment/types';

import { PDF_GENERATION_FAILED_MESSAGE } from '@/domain/pdf/pdfErrors';

import { createPdfStore } from '../pdfStore';

const customer: Customer = {
  id: 'cust_1',
  name: 'Acme Corp',
  phone: '+1 555 0100',
  email: 'billing@acme.test',
  website: null,
  address: '456 Side St',
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const invoice: Invoice = {
  id: 'inv_1',
  invoiceNumber: 'INV-1',
  customerId: 'cust_1',
  customerName: 'Acme Corp',
  invoiceTypeId: 'general',
  issueDate: '2026-01-01',
  dueDate: '2026-01-31',
  notes: null,
  terms: null,
  items: [
    {
      id: 'line_1',
      itemId: null,
      itemName: 'Steel Pipe',
      description: null,
      sku: null,
      quantity: 1,
      unit: 'pcs',
      weight: null,
      length: null,
      width: null,
      height: null,
      unitPrice: 1000,
      discountPercent: null,
      taxPercent: null,
      subtotal: 1000,
      discountAmount: 0,
      taxAmount: 0,
      lineTotal: 1000,
    },
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

async function seedBusinessRepository(): Promise<InMemoryBusinessRepository> {
  const repo = new InMemoryBusinessRepository();
  await repo.saveProfile({
    businessName: 'Metriqo Supplies',
    logoUri: null,
    address: '123 Main St',
    phone: '555-1234',
    email: 'hello@metriqo.test',
    website: null,
    currency: 'USD',
    taxId: 'TAX-1',
    invoicePrefix: 'INV-',
  });
  return repo;
}

/** A fixed local time, so a minute ticking over mid-test never re-renders the file. 22 Dec 2026, 01:48 local. */
const FIXED_NOW = new Date(2026, 11, 22, 1, 48, 30);

async function buildStore(options: { payments?: Payment[]; now?: () => Date } = {}) {
  const pdfService = new FakePdfService();

  const store = createPdfStore({
    invoiceRepository: new InMemoryInvoiceRepository([invoice]),
    customerRepository: new InMemoryCustomerRepository([customer]),
    businessRepository: await seedBusinessRepository(),
    paymentRepository: new InMemoryPaymentRepository(options.payments ?? []),
    pdfService,
    resolveLogo: async () => null,
    now: options.now ?? (() => FIXED_NOW),
  });

  return { store, pdfService };
}

describe('pdfStore', () => {
  it('on web (H-03) shows the invoice preview without ever generating a PDF file', async () => {
    const pdfService = new WebPdfService();
    const generate = jest.spyOn(pdfService, 'generatePdf');
    const store = createPdfStore({
      invoiceRepository: new InMemoryInvoiceRepository([invoice]),
      customerRepository: new InMemoryCustomerRepository([customer]),
      businessRepository: await seedBusinessRepository(),
      paymentRepository: new InMemoryPaymentRepository(),
      pdfService,
      resolveLogo: async () => null,
    });
    await store.getState().loadForInvoice('inv_1');
    await store.getState().setTemplate('modern');
    const state = store.getState();
    expect(state.status).toBe('ready');
    expect(state.data?.invoiceNumber).toBe('INV-1');
    expect(state.pdfUri).toBeNull();
    expect(state.pdfUnavailableMessage).toBe(PDF_UNAVAILABLE_ON_WEB_MESSAGE);
    expect(generate).not.toHaveBeenCalled();
  });

  it('has no "unavailable" message where PDFs work', async () => {
    const { store } = await buildStore();
    expect(store.getState().pdfUnavailableMessage).toBeNull();
  });

  it('loads an invoice and generates a PDF using the business default template', async () => {
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');
    const state = store.getState();
    expect(state.status).toBe('ready');
    expect(state.data?.template).toBe('classic');
    expect(state.pdfUri).toBe('file://fake/invoice-1.pdf');
    expect(pdfService.generatedHtml).toHaveLength(1);
    expect(pdfService.generatedHtml[0]).toContain('INV-1');
  });

  it('sets not-found for a missing invoice', async () => {
    const { store } = await buildStore();
    await store.getState().loadForInvoice('does-not-exist');
    expect(store.getState().status).toBe('not-found');
  });

  it('re-renders and regenerates the PDF when the template changes', async () => {
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');
    await store.getState().setTemplate('modern');
    const state = store.getState();
    expect(state.data?.template).toBe('modern');
    expect(state.pdfUri).toBe('file://fake/invoice-2.pdf');
    expect(pdfService.generatedHtml).toHaveLength(2);
  });

  it('names the PDF after the invoice number for sharing, on load and on template change', async () => {
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');
    await store.getState().setTemplate('compact');
    const number = store.getState().invoice!.invoiceNumber;
    expect(pdfService.generatedFileNames).toEqual([`${number}.pdf`, `${number}.pdf`]);
  });

  it('assembles the brief\'s worked example — $1,000 invoice, $300 + $200 paid -> $500 remaining', async () => {
    const payments: Payment[] = [
      { id: 'p1', invoiceId: 'inv_1', invoiceNumber: 'INV-1', customerId: 'cust_1', customerName: 'Acme Corp', amount: 300, paymentDate: '2026-01-05', method: 'cash', reference: null, notes: null, createdAt: '', updatedAt: '' },
      { id: 'p2', invoiceId: 'inv_1', invoiceNumber: 'INV-1', customerId: 'cust_1', customerName: 'Acme Corp', amount: 200, paymentDate: '2026-01-10', method: 'card', reference: null, notes: null, createdAt: '', updatedAt: '' },
    ];
    const { store } = await buildStore({ payments });
    await store.getState().loadForInvoice('inv_1');
    const { data } = store.getState();
    expect(data?.payment.amountPaid).toBe(500);
    expect(data?.payment.remaining).toBe(500);
  });

  it('previewPdf/sharePdf delegate to the injected PdfService with the generated file', async () => {
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');
    await store.getState().previewPdf();
    await store.getState().sharePdf();
    expect(pdfService.previewedUris).toEqual(['file://fake/invoice-1.pdf']);
    expect(pdfService.sharedPdfCalls).toEqual([{ uri: 'file://fake/invoice-1.pdf', options: { dialogTitle: 'INV-1' } }]);
  });

  it('shareViaEmail attaches the PDF and addresses the customer\'s own email', async () => {
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');
    await store.getState().shareViaEmail();
    expect(pdfService.emailCalls).toHaveLength(1);
    expect(pdfService.emailCalls[0].uri).toBe('file://fake/invoice-1.pdf');
    expect(pdfService.emailCalls[0].options.recipients).toEqual(['billing@acme.test']);
    expect(pdfService.emailCalls[0].options.subject).toContain('INV-1');
  });

  it('exposes no invoice share-link actions, because a link can never open for a customer', async () => {
    const { store } = await buildStore();
    const actions = Object.keys(store.getState());
    expect(actions).not.toEqual(expect.arrayContaining(['shareLink']));
    expect(actions).not.toEqual(expect.arrayContaining(['getShareLink']));
    expect(actions).not.toEqual(expect.arrayContaining(['shareViaWhatsApp']));
  });
});

describe('pdfStore "Generated on" footer time', () => {
  it('prints the device\'s local time at render in the footer, and never changes the invoice\'s own dates', async () => {
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');
    expect(pdfService.generatedOnLabels).toEqual(['Generated on: 22 Dec 2026 | 01:48 AM']);
    const { data, invoice: loaded } = store.getState();
    expect(data?.issueDate).toBe('2026-01-01');
    expect(data?.dueDate).toBe('2026-01-31');
    expect(loaded).toEqual(invoice);
    // Never part of the invoice data that's shown, stored or backed up.
    expect(JSON.stringify(data)).not.toContain('Generated on');
  });

  it('reads the clock afresh for every regeneration (template change)', async () => {
    let now = new Date(2026, 11, 22, 1, 48);
    const { store, pdfService } = await buildStore({ now: () => now });
    await store.getState().loadForInvoice('inv_1');
    now = new Date(2026, 11, 22, 13, 5);
    await store.getState().setTemplate('modern');
    expect(pdfService.generatedOnLabels).toEqual([
      'Generated on: 22 Dec 2026 | 01:48 AM',
      'Generated on: 22 Dec 2026 | 01:05 PM',
    ]);
  });

  it('re-renders before Preview, Share and Email once the minute has passed, but not within the same minute', async () => {
    let now = new Date(2026, 11, 22, 1, 48, 0);
    const { store, pdfService } = await buildStore({ now: () => now });
    await store.getState().loadForInvoice('inv_1');

    now = new Date(2026, 11, 22, 1, 48, 59);
    await store.getState().previewPdf();
    expect(pdfService.generatedHtml).toHaveLength(1);
    expect(pdfService.previewedUris).toEqual(['file://fake/invoice-1.pdf']);

    now = new Date(2026, 11, 22, 1, 50);
    await store.getState().sharePdf();
    expect(pdfService.generatedOnLabels.at(-1)).toBe('Generated on: 22 Dec 2026 | 01:50 AM');
    expect(pdfService.sharedPdfCalls[0].uri).toBe('file://fake/invoice-2.pdf');
    expect(store.getState().pdfUri).toBe('file://fake/invoice-2.pdf');
    // Same file, same pages — only the footer time is new.
    expect(pdfService.generatedHtml[1]).toBe(pdfService.generatedHtml[0]);

    now = new Date(2026, 11, 23, 9, 0);
    await store.getState().shareViaEmail();
    expect(pdfService.generatedOnLabels.at(-1)).toBe('Generated on: 23 Dec 2026 | 09:00 AM');
    expect(pdfService.emailCalls[0].uri).toBe('file://fake/invoice-3.pdf');
  });

  it('still shares the existing file when refreshing its time fails', async () => {
    let now = new Date(2026, 11, 22, 1, 48);
    const { store, pdfService } = await buildStore({ now: () => now });
    await store.getState().loadForInvoice('inv_1');
    jest.spyOn(pdfService, 'generatePdf').mockRejectedValueOnce(new Error('print engine busy'));
    const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      now = new Date(2026, 11, 22, 2, 0);
      await store.getState().sharePdf();
      expect(pdfService.sharedPdfCalls[0].uri).toBe('file://fake/invoice-1.pdf');
      expect(store.getState().status).toBe('ready');
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });
});

describe('pdfStore failures (BUG-12)', () => {
  const RAW = "Cannot destructure property 'uri' of '(intermediate value)' as it is undefined.";

  it('shows a friendly message, never the raw exception, and logs only a dev diagnostic without invoice data', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, pdfService } = await buildStore();
    pdfService.generatePdf = jest.fn().mockRejectedValue(new TypeError(RAW));

    await store.getState().loadForInvoice('inv_1');

    expect(store.getState().status).toBe('error');
    expect(store.getState().error).toBe(PDF_GENERATION_FAILED_MESSAGE);
    expect(store.getState().error).not.toContain('destructure');
    expect(warn).toHaveBeenCalledWith('[PDF] generating the invoice PDF failed', `TypeError: ${RAW}`);
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain('Acme Corp');
    expect(logged).not.toContain('INV-1');
    warn.mockRestore();
  });

  it.each([
    ['undefined', undefined],
    ['an empty string', ''],
    ['a non-string', { uri: 'x' }],
  ])('treats a "successful" result of %s as a failure, not a ready PDF', async (_label, result) => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, pdfService } = await buildStore();
    pdfService.generatePdf = jest.fn().mockResolvedValue(result as never);

    await store.getState().loadForInvoice('inv_1');

    expect(store.getState().status).toBe('error');
    expect(store.getState().pdfUri).toBeNull();
    expect(store.getState().error).toBe(PDF_GENERATION_FAILED_MESSAGE);
    (console.warn as jest.Mock).mockRestore();
  });

  it('retry regenerates with the template that failed, and recovers', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store, pdfService } = await buildStore();
    await store.getState().loadForInvoice('inv_1');

    const original = pdfService.generatePdf.bind(pdfService);
    pdfService.generatePdf = jest.fn().mockRejectedValueOnce(new Error('print failed')).mockImplementation(original);
    await store.getState().setTemplate('modern');
    expect(store.getState().status).toBe('error');

    await store.getState().retry();

    expect(store.getState().status).toBe('ready');
    expect(store.getState().data?.template).toBe('modern');
    expect(store.getState().error).toBeNull();
    (console.warn as jest.Mock).mockRestore();
  });
});

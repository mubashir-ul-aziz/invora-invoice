import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { FakePdfService } from '@/data/pdf/FakePdfService';
import type { Customer } from '@/domain/customer/types';
import type { Invoice } from '@/domain/invoice/types';
import { EMPTY_INVOICE_SETTINGS_INPUT } from '@/domain/business/types';
import { defaultPdfPageSize, PDF_PAGE_DIMENSIONS, resolvePdfPageSize } from '@/domain/pdf/pageSize';
import { renderInvoiceHtml } from '@/domain/pdf/renderInvoiceHtml';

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


async function buildStore(business: InMemoryBusinessRepository) {
  const pdfService = new FakePdfService();
  const store = createPdfStore({
    invoiceRepository: new InMemoryInvoiceRepository([invoice]),
    customerRepository: new InMemoryCustomerRepository([customer]),
    businessRepository: business,
    paymentRepository: new InMemoryPaymentRepository([]),
    pdfService,
    resolveLogo: async () => null,
  });
  return { store, pdfService };
}

describe('PDF paper size and text size (M-23)', () => {
  it('Automatic is US Letter in Letter regions and A4 elsewhere; an explicit choice wins', () => {
    expect(defaultPdfPageSize('US')).toBe('letter');
    expect(defaultPdfPageSize('CA')).toBe('letter');
    expect(defaultPdfPageSize('GB')).toBe('a4');
    expect(defaultPdfPageSize('DE')).toBe('a4');
    expect(defaultPdfPageSize(null)).toBe('a4');
    expect(resolvePdfPageSize(null, 'US')).toBe('letter');
    expect(resolvePdfPageSize('a4', 'US')).toBe('a4');
    expect(resolvePdfPageSize('letter', 'FR')).toBe('letter');
    expect(PDF_PAGE_DIMENSIONS.a4).toEqual({ width: 595, height: 842 });
  });

  it('generates the PDF on the chosen paper size, with a matching @page rule', async () => {
    const business = await seedBusinessRepository();
    await business.saveInvoiceSettings({ ...EMPTY_INVOICE_SETTINGS_INPUT, pdfPageSize: 'a4' });
    const { store, pdfService } = await buildStore(business);

    await store.getState().loadForInvoice('inv_1');

    expect(pdfService.generatedPageSizes).toEqual(['a4']);
    expect(pdfService.generatedHtml[0]).toContain('@page { size: A4;');

    await store.getState().setTemplate('modern');
    expect(pdfService.generatedPageSizes).toEqual(['a4', 'a4']);
  });

  it('keeps the stored paper size when a settings save leaves it out', async () => {
    const business = await seedBusinessRepository();
    await business.saveInvoiceSettings({ ...EMPTY_INVOICE_SETTINGS_INPUT, pdfPageSize: 'letter' });
    const { pdfPageSize: _omitted, ...withoutPageSize } = { ...EMPTY_INVOICE_SETTINGS_INPUT, pdfPageSize: undefined };
    await business.saveInvoiceSettings({ ...withoutPageSize, defaultTaxRate: 5 });
    expect((await business.getInvoiceSettings())?.pdfPageSize).toBe('letter');
  });

  it('sets every body text style to at least 9pt', async () => {
    const business = await seedBusinessRepository();
    const { store } = await buildStore(business);
    await store.getState().loadForInvoice('inv_1');
    const html = renderInvoiceHtml(store.getState().data!);
    const sizes = [...html.matchAll(/font-size:\s*([\d.]+)(px|pt)/g)].map(([, n, unit]) => ({ n: Number(n), unit }));
    expect(sizes.length).toBeGreaterThan(10);
    expect(sizes.filter((s) => s.unit === 'px')).toEqual([]);
    expect(Math.min(...sizes.map((s) => s.n))).toBeGreaterThanOrEqual(9);
    expect(html).toContain('font-size: 10pt; line-height: 1.4');
  });
});

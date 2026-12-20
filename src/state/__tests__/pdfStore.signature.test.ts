import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { FakePdfService } from '@/data/pdf/FakePdfService';
import type { BusinessProfileInput } from '@/domain/business/types';
import type { Customer } from '@/domain/customer/types';
import { toBusinessSnapshot } from '@/domain/invoice/partySnapshot';

import { createInvoiceStore } from '../invoiceStore';
import { createPdfStore } from '../pdfStore';

const customer: Customer = {
  id: 'cust_1',
  name: 'Acme Corp',
  phone: null,
  email: null,
  website: null,
  address: null,
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const profile: BusinessProfileInput = {
  businessName: 'Tiles Ltd',
  logoUri: null,
  address: null,
  phone: null,
  email: null,
  website: null,
  currency: 'USD',
  taxId: null,
  invoicePrefix: 'INV-',
  signatureUri: 'file://old-signature.svg',
  stampUri: 'file://old-stamp.png',
  signatoryName: 'Ali Khan',
  signatoryTitle: 'Owner',
};

/** The test "reader" returns the uri itself, so the PDF data shows which file was used. */
async function setUp(resolveLogo: (uri: string | null) => Promise<string | null> = async (uri) => uri) {
  const invoices = new InMemoryInvoiceRepository();
  const business = new InMemoryBusinessRepository();
  await business.saveProfile(profile);
  const invoiceStore = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository());
  const pdfService = new FakePdfService();
  const pdfStore = createPdfStore({
    invoiceRepository: invoices,
    customerRepository: new InMemoryCustomerRepository([customer]),
    businessRepository: business,
    paymentRepository: new InMemoryPaymentRepository(),
    pdfService,
    resolveLogo,
  });
  return { invoices, business, invoiceStore, pdfStore, pdfService };
}

function issue(store: ReturnType<typeof createInvoiceStore>) {
  return store.getState().create({
    customerId: 'cust_1',
    customerName: 'Acme Corp',
    invoiceTypeId: 'general',
    issueDate: '2026-01-01',
    dueDate: null,
    notes: null,
    terms: null,
    items: [
      {
        itemId: null,
        itemName: 'Widget',
        description: null,
        sku: null,
        quantity: 1,
        unit: null,
        weight: null,
        length: null,
        width: null,
        height: null,
        unitPrice: 100,
        discountPercent: null,
        taxPercent: null,
      },
    ],
  } as never);
}

describe('invoice PDF signature and stamp', () => {
  it('freezes them on the invoice when it is issued, and prints them', async () => {
    const { invoiceStore, pdfStore, pdfService } = await setUp();
    const created = await issue(invoiceStore);
    expect(created.businessSnapshot).toMatchObject({
      signatureUri: 'file://old-signature.svg',
      stampUri: 'file://old-stamp.png',
      signatoryName: 'Ali Khan',
      signatoryTitle: 'Owner',
    });

    await pdfStore.getState().loadForInvoice(created.id);

    expect(pdfStore.getState().data?.signature).toEqual({
      signatureDataUri: 'file://old-signature.svg',
      stampDataUri: 'file://old-stamp.png',
      name: 'Ali Khan',
      title: 'Owner',
    });
    expect(pdfService.generatedHtml[0]).toContain('<div class="signature-block">');
  });

  it('keeps an issued invoice’s signature after the owner changes theirs', async () => {
    const { invoiceStore, business, pdfStore } = await setUp();
    const created = await issue(invoiceStore);
    await business.saveProfile({ ...profile, signatureUri: 'file://new-signature.svg', signatoryName: 'New Signer' });

    await pdfStore.getState().loadForInvoice(created.id);

    expect(pdfStore.getState().data?.signature).toMatchObject({
      signatureDataUri: 'file://old-signature.svg',
      name: 'Ali Khan',
    });
  });

  it('uses the current one when the frozen file is gone (e.g. restored on another device)', async () => {
    const resolve = async (uri: string | null) => (uri === 'file://old-signature.svg' ? null : uri);
    const { invoiceStore, business, pdfStore } = await setUp(resolve);
    const created = await issue(invoiceStore);
    await business.saveProfile({ ...profile, signatureUri: 'file://new-signature.svg' });

    await pdfStore.getState().loadForInvoice(created.id);

    expect(pdfStore.getState().data?.signature?.signatureDataUri).toBe('file://new-signature.svg');
  });

  it('prints none on an invoice issued before the owner added them', async () => {
    const { invoiceStore, business, pdfStore, pdfService } = await setUp();
    await business.saveProfile({ ...profile, signatureUri: null, stampUri: null });
    const created = await issue(invoiceStore);
    await business.saveProfile(profile);

    await pdfStore.getState().loadForInvoice(created.id);

    expect(pdfStore.getState().data?.signature).toBeUndefined();
    expect(pdfService.generatedHtml[0]).not.toContain('<div class="signature-block">');
  });

  it('uses the current ones for an invoice frozen before signatures existed', async () => {
    const { invoiceStore, invoices, business, pdfStore } = await setUp();
    const issued = await issue(invoiceStore);
    // What an invoice issued by an older app version holds: a snapshot without the signature keys.
    const legacy = toBusinessSnapshot({ businessName: 'Tiles Ltd', address: null, phone: null, email: null, website: null, taxId: null });
    const { id, invoiceNumber, createdAt: _c, updatedAt: _u, ...input } = (await invoices.getById(issued.id))!;
    const created = await invoices.create(`${invoiceNumber}-legacy`, { ...input, businessSnapshot: legacy } as never);
    expect(created.businessSnapshot).toEqual(legacy);
    expect(id).not.toBe(created.id);
    await business.saveProfile({ ...profile, signatureUri: 'file://current-signature.svg', signatoryName: 'Current Signer' });

    await pdfStore.getState().loadForInvoice(created.id);

    expect(pdfStore.getState().data?.signature).toMatchObject({
      signatureDataUri: 'file://current-signature.svg',
      stampDataUri: 'file://old-stamp.png',
      name: 'Current Signer',
    });
  });
});

describe('toBusinessSnapshot — signature fields', () => {
  const base = { businessName: 'A', address: null, phone: null, email: null, website: null, taxId: null };

  it('copies them when the source has them, null included', () => {
    expect(toBusinessSnapshot({ ...base, signatureUri: 'file://s.svg', stampUri: null, signatoryName: 'Ali', signatoryTitle: null })).toEqual({
      ...base,
      signatureUri: 'file://s.svg',
      stampUri: null,
      signatoryName: 'Ali',
      signatoryTitle: null,
    });
  });

  it('leaves them out (unknown) when the source does not have them', () => {
    const snapshot = toBusinessSnapshot(base);
    expect('signatureUri' in snapshot).toBe(false);
    expect('stampUri' in snapshot).toBe(false);
    expect('signatoryName' in snapshot).toBe(false);
  });
});

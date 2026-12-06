import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { InMemoryCustomerRepository } from '@/data/customer/InMemoryCustomerRepository';
import type { BackfillDatabase } from '@/data/db/invoiceSnapshotBackfill';
import { backfillInvoiceSnapshots } from '@/data/db/invoiceSnapshotBackfill';
import { InMemoryInvoiceRepository } from '@/data/invoice/InMemoryInvoiceRepository';
import { InMemoryPaymentRepository } from '@/data/payment/InMemoryPaymentRepository';
import { ZeroPaymentTotalsRepository } from '@/data/paymentTotals/ZeroPaymentTotalsRepository';
import { FakePdfService } from '@/data/pdf/FakePdfService';
import type { Customer } from '@/domain/customer/types';
import type { Invoice } from '@/domain/invoice/types';
import { createInvoiceStore } from '@/state/invoiceStore';
import { createPdfStore } from '@/state/pdfStore';

import {
  parseBusinessSnapshot,
  parseCustomerSnapshot,
  parseFrozenFieldKeys,
  toBusinessSnapshot,
} from '../partySnapshot';

const customer: Customer = {
  id: 'cust_1',
  name: 'Acme Corp',
  phone: '+1 555 0100',
  email: 'old@acme.test',
  website: null,
  address: 'Old Road',
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const line = {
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
};

const profile = {
  businessName: 'Old Name Ltd',
  logoUri: 'file://old-logo.png',
  address: 'Old Street',
  phone: '555-1',
  email: 'hello@old.test',
  website: null,
  currency: 'USD',
  taxId: 'OLD-TAX',
  invoicePrefix: 'INV-',
  nextInvoiceNumber: 1,
};

async function setUp(resolveLogo: (uri: string | null) => Promise<string | null> = async (uri) => uri) {
  const invoices = new InMemoryInvoiceRepository();
  const customers = new InMemoryCustomerRepository([customer]);
  const business = new InMemoryBusinessRepository();
  await business.saveProfile(profile);
  const invoiceStore = createInvoiceStore(invoices, business, new ZeroPaymentTotalsRepository());
  const pdfService = new FakePdfService();
  const pdfStore = createPdfStore({
    invoiceRepository: invoices,
    customerRepository: customers,
    businessRepository: business,
    paymentRepository: new InMemoryPaymentRepository(),
    pdfService,
    resolveLogo,
  });
  return { invoices, customers, business, invoiceStore, pdfStore, pdfService };
}

function issue(store: ReturnType<typeof createInvoiceStore>, overrides: Record<string, unknown> = {}) {
  return store.getState().create({
    customerId: 'cust_1',
    customerName: 'Acme Corp',
    customerSnapshot: { name: 'Acme Corp', phone: '+1 555 0100', email: 'old@acme.test', website: null, address: 'Old Road' },
    invoiceTypeId: 'general',
    issueDate: '2026-01-01',
    dueDate: null,
    notes: null,
    terms: null,
    items: [line],
    ...overrides,
  } as never);
}

describe('historical invoice PDFs', () => {
  it('freezes the seller when the invoice is created', async () => {
    const { invoiceStore } = await setUp();
    const created = await issue(invoiceStore);
    expect(created.businessSnapshot).toMatchObject({ businessName: 'Old Name Ltd', taxId: 'OLD-TAX', logoUri: 'file://old-logo.png' });
  });

  it('does not change after the business and customer are edited', async () => {
    const { invoiceStore, business, customers, pdfStore, pdfService } = await setUp();
    const created = await issue(invoiceStore);
    await pdfStore.getState().loadForInvoice(created.id);
    const before = pdfService.generatedHtml[0];

    await business.saveProfile({ ...profile, businessName: 'New Name Inc', address: 'New Street', taxId: 'NEW-TAX', logoUri: 'file://new-logo.png' });
    await customers.update('cust_1', { ...customer, name: 'Renamed Co', address: 'New Road', email: 'new@acme.test' });
    await pdfStore.getState().loadForInvoice(created.id);

    expect(pdfService.generatedHtml[1]).toBe(before);
    expect(pdfService.generatedHtml[1]).toContain('Old Name Ltd');
    expect(pdfService.generatedHtml[1]).not.toContain('New Name Inc');
    expect(pdfService.generatedHtml[1]).not.toContain('Renamed Co');
  });

  it('keeps the frozen details when an invoice is edited', async () => {
    const { invoiceStore, invoices, business } = await setUp();
    const created = await issue(invoiceStore);
    await business.saveProfile({ ...profile, businessName: 'New Name Inc' });

    await invoiceStore.getState().update(created.id, { issueDate: '2026-02-01', dueDate: null, notes: 'edited', terms: null, items: [line] });

    expect((await invoices.getById(created.id))?.businessSnapshot?.businessName).toBe('Old Name Ltd');
  });

  it('emails the customer’s current address even though the PDF is frozen', async () => {
    const { invoiceStore, customers, pdfStore, pdfService } = await setUp();
    const created = await issue(invoiceStore);
    await customers.update('cust_1', { ...customer, email: 'new@acme.test' });

    await pdfStore.getState().loadForInvoice(created.id);
    await pdfStore.getState().shareViaEmail();

    expect(pdfService.emailCalls[0].options.recipients).toEqual(['new@acme.test']);
    expect(pdfStore.getState().data?.customer.email).toBe('old@acme.test');
  });

  it('freezes the custom-field selection on custom invoices only', async () => {
    const { invoiceStore, business, pdfStore } = await setUp();
    await business.saveInvoiceTypeSelection({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'unitPrice', 'quantity'] });
    const custom = await issue(invoiceStore, { invoiceTypeId: 'custom' });
    const general = await issue(invoiceStore);
    expect(custom.customFieldKeys).toEqual(expect.arrayContaining(['itemName', 'unitPrice', 'quantity']));
    expect(custom.customFieldKeys).not.toContain('weight');
    expect(general.customFieldKeys).toBeNull();

    await business.saveInvoiceTypeSelection({ invoiceTypeId: 'custom', customFieldKeys: ['itemName', 'unitPrice', 'weight'] });
    await pdfStore.getState().loadForInvoice(custom.id);

    const fields = pdfStore.getState().data?.fieldConfig.fields.map((field) => field.key);
    expect(fields).toContain('quantity');
    expect(fields).not.toContain('weight');
  });

  describe('logo', () => {
    it('uses the frozen logo after the current logo changes', async () => {
      const { invoiceStore, business, pdfStore } = await setUp();
      const created = await issue(invoiceStore);
      await business.saveProfile({ ...profile, logoUri: 'file://new-logo.png' });
      await pdfStore.getState().loadForInvoice(created.id);
      expect(pdfStore.getState().data?.logoDataUri).toBe('file://old-logo.png');
    });

    it('falls back to the current logo when the frozen file is gone', async () => {
      const resolve = async (uri: string | null) => (uri === 'file://old-logo.png' ? null : uri);
      const { invoiceStore, business, pdfStore } = await setUp(resolve);
      const created = await issue(invoiceStore);
      await business.saveProfile({ ...profile, logoUri: 'file://new-logo.png' });
      await pdfStore.getState().loadForInvoice(created.id);
      expect(pdfStore.getState().data?.logoDataUri).toBe('file://new-logo.png');
    });

    it('shows no logo when the business had none at the time', async () => {
      const { invoiceStore, business, pdfStore } = await setUp();
      await business.saveProfile({ ...profile, logoUri: null });
      const created = await issue(invoiceStore);
      await business.saveProfile({ ...profile, logoUri: 'file://new-logo.png' });
      await pdfStore.getState().loadForInvoice(created.id);
      expect(pdfStore.getState().data?.logoDataUri).toBeNull();
    });
  });

  it('still builds a PDF for a pre-snapshot invoice, from the current details', async () => {
    const legacy: Invoice = {
      id: 'legacy',
      invoiceNumber: 'INV-0',
      customerId: 'cust_1',
      customerName: 'Acme Corp',
      invoiceTypeId: 'general',
      issueDate: '2026-01-01',
      dueDate: null,
      notes: null,
      terms: null,
      items: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const { business } = await setUp();
    const pdfService = new FakePdfService();
    const store = createPdfStore({
      invoiceRepository: new InMemoryInvoiceRepository([legacy]),
      customerRepository: new InMemoryCustomerRepository([customer]),
      businessRepository: business,
      paymentRepository: new InMemoryPaymentRepository(),
      pdfService,
      resolveLogo: async () => null,
    });

    await store.getState().loadForInvoice('legacy');

    expect(store.getState().status).toBe('ready');
    expect(store.getState().data?.business.businessName).toBe('Old Name Ltd');
  });
});

describe('snapshot parsing', () => {
  it.each(['', 'not json', '[]', '42', '{"businessName":7}', '{"businessName":"x","phone":7}'])(
    'rejects a damaged business snapshot: %s',
    (raw) => expect(parseBusinessSnapshot(raw)).toBeNull(),
  );

  it.each(['', 'not json', '{"name":null}', '{"name":"x","email":1}'])('rejects a damaged customer snapshot: %s', (raw) =>
    expect(parseCustomerSnapshot(raw)).toBeNull(),
  );

  it('returns null for no value', () => {
    expect(parseBusinessSnapshot(null)).toBeNull();
    expect(parseCustomerSnapshot(undefined)).toBeNull();
    expect(parseFrozenFieldKeys(null)).toBeNull();
  });

  it('reads field keys only from a string array', () => {
    expect(parseFrozenFieldKeys('["itemName"]')).toEqual(['itemName']);
    expect(parseFrozenFieldKeys('[1]')).toBeNull();
    expect(parseFrozenFieldKeys('{"a":1}')).toBeNull();
  });

  it('leaves the logo unknown when none was supplied, and null when there was none', () => {
    const base = { businessName: 'A', address: null, phone: null, email: null, website: null, taxId: null };
    expect(toBusinessSnapshot(base)).not.toHaveProperty('logoUri');
    expect(toBusinessSnapshot({ ...base, logoUri: null }).logoUri).toBeNull();
  });
});

describe('backfillInvoiceSnapshots', () => {
  type Row = Record<string, string | null>;

  function fakeDb(invoices: Row[], business: Row[], customers: Row[]) {
    const updates: (string | null)[][] = [];
    let transactions = 0;
    const db: BackfillDatabase = {
      getAllAsync: async <T,>(sql: string) => {
        if (sql.includes('FROM invoice')) return invoices as unknown as T[];
        if (sql.includes('FROM business')) return business as unknown as T[];
        return customers as unknown as T[];
      },
      runAsync: async (_sql, params) => {
        updates.push(params);
      },
      withTransactionAsync: async (task) => {
        transactions += 1;
        await task();
      },
    };
    return { db, updates, transactions: () => transactions };
  }

  const pendingInvoice: Row = {
    id: 'i1',
    customer_id: 'c1',
    customer_name: 'Name At Issue',
    invoice_type: 'general',
    business_snapshot: null,
    customer_snapshot: null,
    custom_field_keys: null,
  };
  const businessRow: Row = {
    name: 'Acme',
    address: 'A St',
    phone: null,
    email: null,
    website: null,
    tax_id: 'T1',
    logo_uri: 'file://logo.png',
    custom_invoice_fields: '["itemName"]',
  };
  const customerRow: Row = { id: 'c1', phone: '1', email: 'c@x.test', website: null, address: 'C St' };

  it('does nothing when no invoice is waiting', async () => {
    const { db, updates, transactions } = fakeDb([], [businessRow], [customerRow]);
    await backfillInvoiceSnapshots(db);
    expect(updates).toHaveLength(0);
    expect(transactions()).toBe(0);
  });

  it('freezes the current business, and keeps the name the invoice was issued under', async () => {
    const { db, updates } = fakeDb([pendingInvoice], [businessRow], [customerRow]);
    await backfillInvoiceSnapshots(db);

    const [businessJson, customerJson, fieldKeys, id] = updates[0];
    expect(id).toBe('i1');
    expect(fieldKeys).toBeNull();
    expect(parseBusinessSnapshot(businessJson)).toMatchObject({ businessName: 'Acme', taxId: 'T1', logoUri: 'file://logo.png' });
    expect(parseCustomerSnapshot(customerJson)).toMatchObject({ name: 'Name At Issue', email: 'c@x.test' });
  });

  it('freezes the custom-field selection on custom invoices', async () => {
    const { db, updates } = fakeDb([{ ...pendingInvoice, invoice_type: 'custom' }], [businessRow], [customerRow]);
    await backfillInvoiceSnapshots(db);
    expect(updates[0][2]).toBe('["itemName"]');
  });

  it('leaves the snapshots empty when there is no business or customer to copy', async () => {
    const { db, updates } = fakeDb([pendingInvoice], [], []);
    await backfillInvoiceSnapshots(db);
    expect(updates[0].slice(0, 3)).toEqual([null, null, null]);
  });

  it('writes in one transaction', async () => {
    const { db, transactions } = fakeDb([pendingInvoice, { ...pendingInvoice, id: 'i2' }], [businessRow], [customerRow]);
    await backfillInvoiceSnapshots(db);
    expect(transactions()).toBe(1);
  });
});

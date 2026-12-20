import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { businessFormSchema, businessFormToProfileInput, businessToFormDefaults } from '@/domain/business/combinedForm';
import type { BusinessProfile } from '@/domain/business/types';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { Invoice } from '@/domain/invoice/types';

import { buildInvoicePdfData } from '../buildInvoicePdfData';
import { renderInvoiceHtml } from '../renderInvoiceHtml';
import type { InvoiceTemplate } from '../types';

const business: BusinessProfile = {
  id: 'default',
  businessName: 'Acme',
  logoUri: null,
  address: null,
  phone: '555-0000',
  email: null,
  website: null,
  currency: 'USD',
  taxId: null,
  bankAccountNumber: 'PK36 SCBL 0000 0011 2345 6702',
  businessCode: '483920',
  invoicePrefix: 'INV-',
  nextInvoiceNumber: 2,
  updatedAt: '',
};

const invoice: Invoice = {
  id: 'inv-1',
  invoiceNumber: 'INV-01',
  customerId: 'c1',
  customerName: 'Customer',
  invoiceTypeId: 'general',
  issueDate: '2026-01-01',
  dueDate: null,
  notes: null,
  terms: null,
  items: [],
  createdAt: '',
  updatedAt: '',
};

function build(profile: BusinessProfile | null, template: InvoiceTemplate = 'classic', inv: Invoice = invoice) {
  return buildInvoicePdfData({
    template,
    invoice: inv,
    totals: { subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0 },
    status: 'unpaid',
    payments: [],
    business: profile,
    customer: null,
    fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
    logoDataUri: null,
  });
}

describe('bank account number on the invoice PDF', () => {
  it.each<InvoiceTemplate>(['classic', 'modern', 'compact'])(
    'prints it on its own line below the phone | email | website row, in the same style (%s)',
    (template) => {
      const html = renderInvoiceHtml(
        build({ ...business, email: 'a@b.test', website: 'https://acme.test', taxId: 'TAX-9' }, template),
      );
      // Phone | email | website row, then the bank account line below it, the full number kept.
      expect(html).toContain(
        '<div class="muted header-contact"><div class="contact-row"><span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">555-0000</span></span><span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="mailto:a@b.test">a@b.test</a></span></span><span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="https://acme.test">https://acme.test</a></span></span></div></div>\n      <div class="muted header-bank">Bank account: <span class="contact-value">PK36 SCBL 0000 0011 2345 6702</span></div>',
      );
      // Not under the invoice number.
      expect(html).toContain('<div class="invoice-number">INV-01</div>\n      <div style="margin-top:6px"');
    },
  );

  it('prints no bank account line when none is set', () => {
    for (const value of [null, undefined, '']) {
      const html = renderInvoiceHtml(build({ ...business, bankAccountNumber: value }));
      expect(html).not.toContain('Bank account');
    }
    expect(renderInvoiceHtml(build(null))).not.toContain('Bank account');
  });

  it('escapes it', () => {
    const html = renderInvoiceHtml(build({ ...business, bankAccountNumber: '<b>12</b>' }));
    expect(html).toContain('Bank account: <span class="contact-value">&lt;b&gt;12&lt;/b&gt;</span>');
  });

  it('uses the current business profile even for an invoice with a frozen business snapshot', () => {
    const data = build(business, 'classic', {
      ...invoice,
      businessSnapshot: { businessName: 'Old', address: null, phone: null, email: null, website: null, taxId: null },
    });
    expect(data.business.bankAccountNumber).toBe('PK36 SCBL 0000 0011 2345 6702');
    expect(data.business.businessName).toBe('Old');
  });

  it('leaves every total unchanged', () => {
    const withAccount = build(business);
    const without = build({ ...business, bankAccountNumber: null });
    expect(withAccount.totals).toEqual(without.totals);
    expect(withAccount.payment).toEqual(without.payment);
  });
});

describe('bank account number on the business form', () => {
  const base = businessToFormDefaults(null, null);

  it('is saved trimmed, and empty means not set', () => {
    const filled = businessFormSchema.parse({ ...base, businessName: 'Acme', bankAccountNumber: '  1234 5678  ' });
    expect(businessFormToProfileInput(filled).bankAccountNumber).toBe('1234 5678');
    const empty = businessFormSchema.parse({ ...base, businessName: 'Acme', bankAccountNumber: '   ' });
    expect(businessFormToProfileInput(empty).bankAccountNumber).toBeNull();
  });

  it('rejects more than 35 characters and accepts exactly 35', () => {
    const result = businessFormSchema.safeParse({ ...base, businessName: 'Acme', bankAccountNumber: '1'.repeat(36) });
    expect(result.success).toBe(false);
    const exact = businessFormSchema.safeParse({ ...base, businessName: 'Acme', bankAccountNumber: '1'.repeat(35) });
    expect(exact.success).toBe(true);
  });

  it('is pre-filled from the saved profile', () => {
    expect(businessToFormDefaults(business, null).bankAccountNumber).toBe('PK36 SCBL 0000 0011 2345 6702');
  });
});

describe('bank account number in the business repository', () => {
  it('keeps the stored value when a save leaves it out, and through invoice-settings saves', async () => {
    const repo = new InMemoryBusinessRepository();
    const { id: _id, updatedAt: _u, businessCode: _b, nextInvoiceNumber: _n, ...input } = business;
    await repo.saveProfile(input);
    const { bankAccountNumber: _omit, ...withoutAccount } = input;
    await repo.saveProfile({ ...withoutAccount, phone: '555-1111' });
    await repo.saveInvoiceSettings({
      invoicePrefix: 'INV-',
      currency: 'USD',
      defaultTaxRate: null,
      defaultPaymentTermsDays: null,
      defaultInvoiceTemplate: 'classic',
      invoiceType: 'general',
    });
    expect((await repo.getProfile())?.bankAccountNumber).toBe('PK36 SCBL 0000 0011 2345 6702');

    await repo.saveProfile({ ...input, bankAccountNumber: null });
    expect((await repo.getProfile())?.bankAccountNumber).toBeNull();
  });
});

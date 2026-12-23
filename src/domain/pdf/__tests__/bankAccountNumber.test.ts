import { InMemoryBusinessRepository } from '@/data/business/InMemoryBusinessRepository';
import { businessFormSchema, businessFormToProfileInput, businessToFormDefaults } from '@/domain/business/combinedForm';
import type { BusinessProfile } from '@/domain/business/types';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { Invoice } from '@/domain/invoice/types';
import type { InvoicePaymentMethodSnapshot } from '@/domain/paymentMethod/snapshot';

import { buildInvoicePdfData } from '../buildInvoicePdfData';
import { renderInvoiceHtml } from '../renderInvoiceHtml';
import type { InvoiceTemplate } from '../types';

/**
 * The old single "Bank Account Number" (`business.bank_account_number`) after payment methods replaced it: the
 * column is kept, no longer printed in the header, and still shown — in the How to Pay box — on invoices saved
 * before payment methods existed (`paymentMethods` absent).
 */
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

/** Saved before payment methods existed: no `paymentMethods` key at all. */
const legacyInvoice: Invoice = {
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

const wallet: InvoicePaymentMethodSnapshot = {
  id: 'pm2',
  type: 'wallet',
  providerName: 'JazzCash',
  accountHolder: 'Ali Khan',
  accountId: '0300 1234567',
  extraDetails: null,
  paymentLink: null,
  instructions: null,
};

function build(profile: BusinessProfile | null, template: InvoiceTemplate = 'classic', inv: Invoice = legacyInvoice) {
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

function header(html: string): string {
  return html.slice(html.indexOf('<div class="header">'), html.indexOf('<div class="section two-col">'));
}

describe('legacy bank account number on the invoice PDF', () => {
  it.each<InvoiceTemplate>(['classic', 'modern', 'compact'])('is never printed in the header any more (%s)', (template) => {
    const html = renderInvoiceHtml(build({ ...business, email: 'a@b.test' }, template));
    expect(header(html)).not.toContain('PK36');
    expect(html).not.toContain('header-bank');
  });

  it.each<InvoiceTemplate>(['classic', 'modern', 'compact'])(
    'an invoice from before payment methods shows it as a Bank method in the How to Pay box, beside the totals (%s)',
    (template) => {
      const html = renderInvoiceHtml(build(business, template));
      const summary = html.slice(html.indexOf('<div class="summary">'), html.indexOf('<div class="totals">'));
      expect(summary).toContain('How to Pay');
      expect(summary).toContain('<div class="pay-provider">Bank</div>');
      expect(summary).toContain('<div>Account Number: PK36 SCBL 0000 0011 2345 6702</div>');
      expect(summary).toContain('Reference: INV-01');
    },
  );

  it('shows no box when no legacy number was ever set', () => {
    for (const value of [null, undefined, '', '   ']) {
      expect(renderInvoiceHtml(build({ ...business, bankAccountNumber: value }))).not.toContain('How to Pay');
    }
    expect(renderInvoiceHtml(build(null))).not.toContain('How to Pay');
  });

  it('is not shown on an invoice saved with payment methods, even with none chosen', () => {
    const none = renderInvoiceHtml(build(business, 'classic', { ...legacyInvoice, paymentMethods: [] }));
    expect(none).not.toContain('How to Pay');
    expect(none).not.toContain('PK36');

    const chosen = renderInvoiceHtml(build(business, 'classic', { ...legacyInvoice, paymentMethods: [wallet] }));
    expect(chosen).toContain('<div class="pay-provider">JazzCash</div>');
    expect(chosen).not.toContain('PK36');
  });

  it('escapes it', () => {
    const html = renderInvoiceHtml(build({ ...business, bankAccountNumber: '<b>12</b>' }));
    expect(html).toContain('Account Number: &lt;b&gt;12&lt;/b&gt;');
  });

  it('leaves every total unchanged', () => {
    const withAccount = build(business);
    const without = build({ ...business, bankAccountNumber: null });
    expect(withAccount.totals).toEqual(without.totals);
    expect(withAccount.payment).toEqual(without.payment);
  });
});

describe('legacy bank account number and the business form', () => {
  it('is no longer a field on the form', () => {
    expect(businessToFormDefaults(business, null)).not.toHaveProperty('bankAccountNumber');
    expect(businessFormSchema.shape).not.toHaveProperty('bankAccountNumber');
  });

  it('a form save leaves it out, so the stored number is kept', async () => {
    const repo = new InMemoryBusinessRepository();
    const { id: _id, updatedAt: _u, businessCode: _b, nextInvoiceNumber: _n, ...input } = business;
    await repo.saveProfile(input);

    const values = businessFormSchema.parse({ ...businessToFormDefaults(business, null), phone: '555-1111' });
    const profileInput = businessFormToProfileInput(values);
    expect(profileInput).not.toHaveProperty('bankAccountNumber');
    await repo.saveProfile(profileInput);

    const saved = await repo.getProfile();
    expect(saved?.phone).toBe('555-1111');
    expect(saved?.bankAccountNumber).toBe('PK36 SCBL 0000 0011 2345 6702');
  });
});

describe('legacy bank account number in the business repository', () => {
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
  });
});

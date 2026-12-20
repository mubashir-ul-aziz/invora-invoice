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
  address: '1 Main St',
  phone: '555-0000',
  email: 'info@example.com',
  website: 'www.example.com',
  currency: 'USD',
  taxId: null,
  bankAccountNumber: 'GB82WEST12345698765432',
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

function render(profile: Partial<BusinessProfile>, template: InvoiceTemplate = 'classic', logoDataUri: string | null = null) {
  return renderInvoiceHtml(
    buildInvoicePdfData({
      template,
      invoice,
      totals: { subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0 },
      status: 'unpaid',
      payments: [],
      business: { ...business, ...profile },
      customer: null,
      fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
      logoDataUri,
    }),
  );
}

/** The header markup only, so customer/table content can't satisfy an assertion. */
const header = (html: string) => html.slice(html.indexOf('<div class="header">'), html.indexOf('<div class="section two-col">'));
const contact = (html: string) => /<div class="muted header-contact">.*?<\/div>/.exec(html)?.[0] ?? '';

const bank = (html: string) => /<div class="muted header-bank">.*?<\/div>/.exec(html)?.[0] ?? '';

describe('invoice PDF header layout', () => {
  it.each<InvoiceTemplate>(['classic', 'modern', 'compact'])(
    'left column: logo | name + address, then phone | email | website, bank account; right: invoice, number, status (%s)',
    (template) => {
      const h = header(render({ taxId: 'TAX-9' }, template, 'data:image/png;base64,AAAA'));
      const order = [
        '<div class="header-logo"><img class="logo"',
        '<div class="business-name">Acme</div>',
        '<div class="muted header-address">1 Main St</div>',
        '<div class="muted header-contact">',
        '<div class="muted header-bank">',
        '<div class="header-invoice">',
        '<div class="invoice-title">Invoice</div>',
        '<div class="invoice-number">INV-01</div>\n      <div style="margin-top:6px" class="status-badge">',
      ].map((marker) => h.indexOf(marker));
      expect(order.every((index) => index >= 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      // The Tax ID is no longer in the header.
      expect(h).not.toContain('Tax ID');
      // The address is inside the name block, beside the logo.
      expect(h).toMatch(/<div class="header-business">\s*<div class="business-name">Acme<\/div>\s*<div class="muted header-address">/);
    },
  );

  it('puts phone, email and website in that order with a separator between each', () => {
    expect(contact(render({}))).toBe(
      '<div class="muted header-contact"><div class="contact-row">'
        + '<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">555-0000</span></span>'
        + '<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="mailto:info@example.com">info@example.com</a></span></span>'
        + '<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="https://www.example.com">www.example.com</a></span></span></div>',
    );
  });

  it('always prints the bank account on its own line below the contact row', () => {
    expect(bank(render({}))).toBe(
      '<div class="muted header-bank">Bank account: <span class="contact-value">GB82WEST12345698765432</span></div>',
    );
    expect(contact(render({}))).not.toContain('Bank account');
    // Still printed when the contact row is empty.
    expect(bank(render({ phone: null, email: null, website: null }))).toContain('GB82WEST12345698765432');
  });

  it('shows only the filled fields, with no empty labels or stray separators', () => {
    expect(contact(render({ phone: null, email: null }))).toBe(
      '<div class="muted header-contact"><div class="contact-row"><span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="https://www.example.com">www.example.com</a></span></span></div>',
    );
    // One "|" per item; the one starting a line is clipped by the row's CSS, so it never shows at a line's edge.
    expect(contact(render({ website: null })).match(/contact-sep/g)).toHaveLength(2);
    const h = header(render({ phone: null, email: null, website: null, bankAccountNumber: null, address: null, taxId: null }));
    for (const cls of ['header-contact"', 'header-bank"', 'header-address"', 'Bank account', 'Tax ID']) {
      expect(h).not.toContain(cls);
    }
  });

  describe('business Tax ID in the Details column', () => {
    const details = (html: string) => html.slice(html.indexOf('<div class="bill-details"'), html.indexOf('<table class="items'));
    const renderWithDue = (dueDate: string | null, taxId: string | null, template: InvoiceTemplate = 'classic') =>
      renderInvoiceHtml(
        buildInvoicePdfData({
          template,
          invoice: { ...invoice, dueDate },
          totals: { subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0 },
          status: 'unpaid',
          payments: [],
          business: { ...business, taxId },
          customer: null,
          fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
          logoDataUri: null,
        }),
      );

    it.each<InvoiceTemplate>(['classic', 'modern', 'compact'])('sits directly below the Due date, styled like the date rows (%s)', (template) => {
      const html = renderWithDue('2026-02-01', 'TAX-9', template);
      expect(details(html)).toMatch(
        /<div class="details-row">Due date: [^<]*<\/div>\s*<div class="details-row">Tax ID: TAX-9<\/div>\s*<\/div>/,
      );
      expect(header(html)).not.toContain('Tax ID');
    });

    it('sits directly below the Invoice date when there is no due date', () => {
      const d = details(renderWithDue(null, 'TAX-9'));
      expect(d).not.toContain('Due date');
      expect(d).toMatch(/<div class="details-row">Invoice date: [^<]*<\/div>\s*<div class="details-row">Tax ID: TAX-9<\/div>/);
    });

    it('adds no row when the business has no Tax ID', () => {
      for (const taxId of [null, '']) {
        const d = details(renderWithDue('2026-02-01', taxId));
        expect(d).not.toContain('Tax ID');
        expect(d.match(/class="details-row"/g)).toHaveLength(2);
      }
    });
  });

  it('shows the logo in a fixed 48×48 box, scaled to fit without stretching or cropping', () => {
    const html = render({}, 'classic', 'data:image/png;base64,AAAA');
    const logoRule = /\.logo \{[^}]*\}/.exec(html)?.[0] ?? '';
    expect(logoRule).toContain('width: 48px;');
    expect(logoRule).toContain('height: 48px;');
    expect(logoRule).toContain('object-fit: contain;');
    expect(logoRule).not.toContain('max-width');
    expect(logoRule).not.toContain('max-height');
    // The wrapper keeps its 20px gap before the business name, and its top lines up with the name's.
    expect(html).toContain('.header-logo { flex: 0 0 auto; margin-right: 20px; margin-top: 3px; }');
    expect(html).toContain('.header-brand { display: flex; align-items: flex-start; }');
  });

  it('leaves out the logo box when there is no logo', () => {
    expect(header(render({}))).not.toContain('header-logo"');
  });

  it('keeps the line breaks of a multi-line address', () => {
    const h = header(render({ address: 'Unit 4, Block B\nIndustrial Estate\nKarachi' }));
    expect(h).toContain('<div class="muted header-address">Unit 4, Block B<br>Industrial Estate<br>Karachi</div>');
  });

  it('prints long values in full: a 35-character bank account, long email, website, name and address', () => {
    const long = {
      businessName: 'The Very Long Business Name Trading And General Supplies Company International',
      email: 'accounts.receivable.department@very-long-business-domain-name.example.com',
      website: 'https://www.very-long-business-domain-name.example.com/invoices/and/more/path',
      bankAccountNumber: 'LC55HEMM000100010012001200023015AB9',
      address: 'Office 1204, 12th Floor, Some Very Long Tower Name, Plot 45-C, Main Boulevard, Phase 6, City, Country',
    };
    expect(long.bankAccountNumber).toHaveLength(35);
    const h = header(render(long));
    expect(h).toContain(`Bank account: <span class="contact-value">${long.bankAccountNumber}</span>`);
    expect(h).toContain(`>${long.email}</a>`);
    expect(h).toContain(`<a href="${long.website}">${long.website}</a>`);
    expect(h).toContain(long.address);
    expect(h).toContain(long.businessName);
  });

  it('escapes link targets and prints values that are not valid links as plain text', () => {
    const h = contact(render({ email: 'a"b@x.test', website: 'not a url' }));
    expect(h).toContain('<a href="mailto:a&quot;b@x.test">a&quot;b@x.test</a>');
    expect(h).toContain('<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">not a url</span></span>');
  });
});

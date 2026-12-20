import type { BusinessProfile } from '@/domain/business/types';
import type { InvoiceBusinessSnapshot } from '@/domain/invoice/partySnapshot';
import type { Invoice } from '@/domain/invoice/types';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';

import { buildInvoicePdfData, type BuildInvoicePdfDataArgs } from '../buildInvoicePdfData';
import { renderInvoiceHtml } from '../renderInvoiceHtml';
import type { InvoiceTemplate } from '../types';

const SIGNATURE = 'data:image/svg+xml;base64,PHN2Zy8+';
const STAMP = 'data:image/png;base64,iVBORw0KGgo=';

const business: BusinessProfile = {
  id: 'default',
  businessName: 'Acme',
  logoUri: null,
  address: null,
  phone: null,
  email: null,
  website: null,
  currency: 'USD',
  taxId: null,
  signatureUri: 'file:///branding/signature-1.svg',
  stampUri: 'file:///branding/stamp-1.png',
  signatoryName: 'Ali Khan',
  signatoryTitle: 'Owner',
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

const snapshot = (extra: Partial<InvoiceBusinessSnapshot> = {}): InvoiceBusinessSnapshot => ({
  businessName: 'Acme',
  address: null,
  phone: null,
  email: null,
  website: null,
  taxId: null,
  ...extra,
});

function build(overrides: Partial<BuildInvoicePdfDataArgs> = {}) {
  return buildInvoicePdfData({
    template: 'classic',
    invoice,
    totals: { subtotal: 0, discountTotal: 0, taxTotal: 0, grandTotal: 0 },
    status: 'unpaid',
    payments: [],
    business,
    customer: null,
    fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
    logoDataUri: null,
    signatureDataUri: SIGNATURE,
    stampDataUri: STAMP,
    ...overrides,
  });
}

describe('buildInvoicePdfData — signature', () => {
  it('carries the resolved images with the name and title', () => {
    expect(build().signature).toEqual({
      signatureDataUri: SIGNATURE,
      stampDataUri: STAMP,
      name: 'Ali Khan',
      title: 'Owner',
    });
  });

  it('leaves the key out entirely when there is neither a signature nor a stamp', () => {
    const data = build({ signatureDataUri: null, stampDataUri: null });
    expect('signature' in data).toBe(false);
    expect('signature' in build({ signatureDataUri: undefined, stampDataUri: undefined })).toBe(false);
  });

  it('works with only a stamp or only a signature', () => {
    expect(build({ signatureDataUri: null }).signature).toMatchObject({ signatureDataUri: null, stampDataUri: STAMP });
    expect(build({ stampDataUri: null }).signature).toMatchObject({ signatureDataUri: SIGNATURE, stampDataUri: null });
  });

  it('uses the name and title frozen on the invoice, even after the profile changed', () => {
    const frozen = { ...invoice, businessSnapshot: snapshot({ signatoryName: 'Old Name', signatoryTitle: null }) };
    expect(build({ invoice: frozen }).signature).toMatchObject({ name: 'Old Name', title: null });
  });

  it('falls back to the current name and title for an invoice frozen before they existed', () => {
    const older = { ...invoice, businessSnapshot: snapshot() };
    expect(build({ invoice: older }).signature).toMatchObject({ name: 'Ali Khan', title: 'Owner' });
  });

  it('treats blank text as not set', () => {
    expect(build({ business: { ...business, signatoryName: '', signatoryTitle: null } }).signature).toMatchObject({
      name: null,
      title: null,
    });
  });
});

describe('renderInvoiceHtml — signature block', () => {
  it.each<InvoiceTemplate>(['classic', 'modern', 'compact'])('prints stamp, signature, line, name and title (%s)', (template) => {
    const html = renderInvoiceHtml(build({ template }));
    expect(html).toContain('<div class="signature-block">');
    expect(html).toContain(`<img class="stamp-img" src="${STAMP}" alt="Company stamp" />`);
    expect(html).toContain(`<img class="signature-img" src="${SIGNATURE}" alt="Signature" />`);
    expect(html).toContain('<div class="signatory-name">Ali Khan</div>');
    expect(html).toContain('<div class="muted signature-caption">Owner</div>');
    // Stamp first, then the signature, both above the line.
    expect(html.indexOf('stamp-img')).toBeLessThan(html.indexOf('signature-img" src'));
    expect(html.indexOf('signature-img" src')).toBeLessThan(html.indexOf('<div class="signature-line">'));
  });

  it('comes after Notes and Terms, at the very end of the document', () => {
    const html = renderInvoiceHtml(build({ invoice: { ...invoice, notes: 'Thanks', terms: 'Net 7' } }));
    expect(html.indexOf('class="notes-terms"')).toBeLessThan(html.indexOf('class="signature-block"'));
    expect(html.indexOf('class="signature-block"')).toBeGreaterThan(html.lastIndexOf('Terms'));
  });

  it('never splits across pages and blends a photo’s white paper into the page', () => {
    const html = renderInvoiceHtml(build());
    expect(html).toMatch(/\.signature-block \{[^}]*page-break-inside: avoid; break-inside: avoid;/);
    expect(html).toMatch(/\.signature-marks img \{[^}]*mix-blend-mode: multiply;/);
  });

  it('says "Authorized Signature" when no title is set, and leaves out a missing name', () => {
    const html = renderInvoiceHtml(build({ business: { ...business, signatoryName: null, signatoryTitle: null } }));
    expect(html).toContain('<div class="muted signature-caption">Authorized Signature</div>');
    expect(html).not.toContain('class="signatory-name"');
  });

  it('prints only the stamp when there is no signature', () => {
    const html = renderInvoiceHtml(build({ signatureDataUri: null }));
    expect(html).toContain('stamp-img');
    expect(html).not.toContain('<img class="signature-img"');
  });

  it('escapes the name and title', () => {
    const html = renderInvoiceHtml(build({ business: { ...business, signatoryName: '<b>Ali</b>', signatoryTitle: 'R&D "Lead"' } }));
    expect(html).toContain('&lt;b&gt;Ali&lt;/b&gt;');
    expect(html).toContain('R&amp;D &quot;Lead&quot;');
    expect(html).not.toContain('<b>Ali</b>');
  });

  it('leaves an invoice without signature or stamp exactly as before', () => {
    const withoutAny = build({ signatureDataUri: null, stampDataUri: null });
    const html = renderInvoiceHtml(withoutAny);
    expect(html).not.toContain('<div class="signature-block">');
    // Nothing added to the page itself: the CSS still defines the classes, but no signature markup reaches the body.
    const body = html.slice(html.indexOf('<body'));
    expect(body).not.toMatch(/signature|stamp/i);
  });
});

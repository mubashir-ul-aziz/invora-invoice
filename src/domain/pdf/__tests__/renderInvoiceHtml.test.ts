import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';

import { buildInvoicePdfData } from '../buildInvoicePdfData';
import { renderInvoiceHtml } from '../renderInvoiceHtml';
import type { InvoiceTemplate } from '../types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';

const weightLine: InvoiceItemSnapshot = {
  id: 'line-1',
  itemId: null,
  itemName: 'Copper Wire',
  description: 'High-grade copper wire, 2mm',
  sku: 'CW-2',
  quantity: 5,
  unit: 'kg',
  weight: 5,
  length: null,
  width: null,
  height: null,
  unitPrice: 20,
  discountPercent: 10,
  taxPercent: 8,
  subtotal: 100,
  discountAmount: 10,
  taxAmount: 7.2,
  lineTotal: 97.2,
};

function buildData(template: InvoiceTemplate) {
  return buildInvoicePdfData({
    template,
    invoice: {
      id: 'inv-1',
      invoiceNumber: 'INV-42',
      customerId: 'cust-1',
      customerName: 'Nuts & Bolts <Ltd>',
      invoiceTypeId: 'custom',
      issueDate: '2026-02-01',
      dueDate: '2026-03-01',
      notes: 'Line one\nLine two',
      terms: 'Due on receipt',
      items: [weightLine],
      createdAt: '',
      updatedAt: '',
    },
    totals: { subtotal: 100, discountTotal: 10, taxTotal: 7.2, grandTotal: 97.2 },
    status: 'unpaid',
    payments: [],
    business: {
      id: 'default',
      businessName: 'Acme & Co',
      logoUri: null,
      address: '1 Main St',
      phone: '555-0000',
      email: 'a@b.test',
      website: 'https://acme.test',
      currency: 'USD',
      taxId: 'TAX-9',
      businessCode: '483920',
      invoicePrefix: 'INV-',
      nextInvoiceNumber: 43,
      updatedAt: '',
    },
    customer: null,
    fieldConfig: resolveInvoiceFieldConfig({
      invoiceTypeId: 'custom',
      customFieldKeys: ['itemName', 'sku', 'quantity', 'unit', 'weight', 'unitPrice', 'discount', 'tax'],
    }),
    logoDataUri: null,
  });
}

describe('renderInvoiceHtml', () => {
  it('includes every required PDF content field for the Classic template', () => {
    const html = renderInvoiceHtml(buildData('classic'));
    expect(html).toContain('Acme &amp; Co'); // business info
    expect(html).toContain('1 Main St'); // address
    expect(html).toContain('Tax ID: TAX-9');
    expect(html).toContain('Nuts &amp; Bolts &lt;Ltd&gt;'); // customer, escaped
    expect(html).toContain('INV-42'); // invoice number
    expect(html).toContain('Copper Wire'); // item
    // SKU, quantity, unit and weight, then discount and tax, inside the Item cell.
    expect(html).toContain('<span class="item-desc">SKU CW-2 · Qty: 5 · Unit kg · Weight: 5</span>');
    expect(html).toContain('<span class="item-desc">Discount (10%) -$10.00 · Tax (8%) +$7.20</span>');
    expect(html).toContain('$20.00'); // rate
    expect(html).toContain('-$10.00'); // totals discount
    expect(html).toContain('$97.20'); // grand total
    expect(html).toContain('Paid');
    expect(html).toContain('Remaining');
    expect(html).toContain('Line one<br>Line two'); // notes, newline-to-br
    expect(html).toContain('Due on receipt'); // terms
    expect(html).toContain('tpl-classic');
  });

  it('shows an "Overpaid" line instead of a negative Remaining once payments exceed the total', () => {
    const data = buildInvoicePdfData({
      template: 'modern',
      invoice: {
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        customerId: 'c1',
        customerName: 'Customer',
        invoiceTypeId: 'general',
        issueDate: '2026-01-01',
        dueDate: null,
        notes: null,
        terms: null,
        items: [
          { ...weightLine, discountAmount: 0, taxAmount: 0, subtotal: 100, lineTotal: 100 },
        ],
        createdAt: '',
        updatedAt: '',
      },
      totals: { subtotal: 100, discountTotal: 0, taxTotal: 0, grandTotal: 100 },
      status: 'paid',
      payments: [
        { id: 'p1', invoiceId: 'inv-1', invoiceNumber: 'INV-1', customerId: 'c1', customerName: 'Customer', amount: 150, paymentDate: '2026-01-02', method: 'cash', reference: null, notes: null, createdAt: '', updatedAt: '' },
      ],
      business: null,
      customer: null,
      fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
      logoDataUri: null,
    });
    const html = renderInvoiceHtml(data);
    expect(html).toContain('Overpaid');
    expect(html).not.toContain('>Remaining<');
    expect(html).toContain('tpl-modern');
  });

  it('renders a Payment History table with date, method, and reference when payments exist', () => {
    const data = buildInvoicePdfData({
      template: 'classic',
      invoice: {
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        customerId: 'c1',
        customerName: 'Customer',
        invoiceTypeId: 'general',
        issueDate: '2026-01-01',
        dueDate: null,
        notes: null,
        terms: null,
        items: [weightLine],
        createdAt: '',
        updatedAt: '',
      },
      totals: { subtotal: 100, discountTotal: 0, taxTotal: 0, grandTotal: 100 },
      status: 'partial',
      payments: [
        { id: 'p1', invoiceId: 'inv-1', invoiceNumber: 'INV-1', customerId: 'c1', customerName: 'Customer', amount: 40, paymentDate: '2026-01-05', method: 'bank_transfer', reference: 'TXN-9981', notes: null, createdAt: '', updatedAt: '' },
      ],
      business: null,
      customer: null,
      fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
      logoDataUri: null,
    });
    const html = renderInvoiceHtml(data);
    expect(html).toContain('Payment History');
    expect(html).toContain('Bank transfer');
    expect(html).toContain('TXN-9981');
    expect(html).toContain('$40.00');
    // Date, Method and Amount sit level with the first line of a long, wrapped Reference, not its middle.
    expect(html).toContain('table.payments td { font-size: 9pt; vertical-align: top; }');
  });

  it('omits the Payment History section entirely when no payments were recorded', () => {
    const html = renderInvoiceHtml(buildData('classic'));
    expect(html).not.toContain('Payment History');
  });

  it('renders the logo image only when a logo data URI is provided', () => {
    const withoutLogo = renderInvoiceHtml(buildData('compact'));
    expect(withoutLogo).not.toContain('<img');

    const dataWithLogo = { ...buildData('compact'), logoDataUri: 'data:image/png;base64,AAAA' };
    const withLogo = renderInvoiceHtml(dataWithLogo);
    expect(withLogo).toContain('<img class="logo" src="data:image/png;base64,AAAA" />');
  });

  it('shows the customer\'s website in the Bill To block when the customer has one', () => {
    const data = buildInvoicePdfData({
      template: 'classic',
      invoice: {
        id: 'inv-1',
        invoiceNumber: 'INV-1',
        customerId: 'cust-1',
        customerName: 'Customer',
        invoiceTypeId: 'general',
        issueDate: '2026-01-01',
        dueDate: null,
        notes: null,
        terms: null,
        items: [weightLine],
        createdAt: '',
        updatedAt: '',
      },
      totals: { subtotal: 100, discountTotal: 0, taxTotal: 0, grandTotal: 100 },
      status: 'unpaid',
      payments: [],
      business: null,
      customer: {
        id: 'cust-1',
        name: 'Nuts & Bolts Ltd',
        phone: '555-1111',
        email: 'buyer@nutsandbolts.test',
        website: 'https://nutsandbolts.test',
        address: '9 Side St',
        notes: null,
        createdAt: '',
        updatedAt: '',
      },
      fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] }),
      logoDataUri: null,
    });

    const html = renderInvoiceHtml(data);
    expect(html).toContain('https://nutsandbolts.test');
    // Address on its own line, then Phone | Email | Website in one row.
    expect(html).toContain(
      '<div class="muted"><div>9 Side St</div><div class="bill-to-contact"><div class="contact-row">'
        + '<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">555-1111</span></span>'
        + '<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="mailto:buyer@nutsandbolts.test">buyer@nutsandbolts.test</a></span></span>'
        + '<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text"><a href="https://nutsandbolts.test">https://nutsandbolts.test</a></span></span></div></div></div>',
    );

    // Only filled fields, no stray separators.
    const phoneOnly = renderInvoiceHtml({ ...data, customer: { ...data.customer, email: null, website: null } });
    expect(phoneOnly).toContain('<div class="bill-to-contact"><div class="contact-row"><span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">555-1111</span></span></div></div>');
    const none = renderInvoiceHtml({ ...data, customer: { ...data.customer, phone: null, email: null, website: null } });
    expect(none).not.toContain('bill-to-contact"');
  });

  it('renders a genuinely different style block per template', () => {
    const classic = renderInvoiceHtml(buildData('classic'));
    const modern = renderInvoiceHtml(buildData('modern'));
    const compact = renderInvoiceHtml(buildData('compact'));
    expect(classic).toContain('tpl-classic');
    expect(modern).toContain('tpl-modern');
    expect(compact).toContain('tpl-compact');
    // Each template's CSS block is distinct.
    expect(classic).not.toEqual(modern);
    expect(modern).not.toEqual(compact);
  });
});

describe('renderInvoiceHtml dates (BUG-19)', () => {
  it('prints invoice and due dates with a month name, never as ambiguous numbers', () => {
    const html = renderInvoiceHtml(buildData('classic'));
    expect(html).toContain(`Invoice date: ${formatDisplayDate('2026-02-01')}`);
    expect(html).toContain(`Due date: ${formatDisplayDate('2026-03-01')}`);
    expect(html).not.toMatch(/\b\d{1,2}\/\d{1,2}\/2026\b/);
  });
});


describe('renderInvoiceHtml word capitalization', () => {
  const templates: InvoiceTemplate[] = ['classic', 'modern', 'compact'];

  it.each(templates)('prints title-cased business / customer names and addresses and item names in the %s template', (template) => {
    const base = buildData(template);
    const data = buildInvoicePdfData({
      template,
      invoice: {
        id: 'inv-1',
        invoiceNumber: 'inv-42',
        customerId: 'cust-1',
        customerName: 'nuts & bolts',
        invoiceTypeId: 'custom',
        issueDate: '2026-02-01',
        dueDate: null,
        notes: 'keep as typed',
        terms: null,
        items: [{ ...weightLine, itemName: 'premium cotton fabric <xl>', description: 'soft weave' }],
        createdAt: '',
        updatedAt: '',
      },
      totals: base.totals,
      status: 'unpaid',
      payments: [],
      business: {
        id: 'default',
        businessName: 'metriqo trading & co',
        logoUri: null,
        address: 'shop 12, main road, karachi',
        phone: '+92 300 1234567',
        email: 'sales@metriqo.test',
        website: 'www.metriqo.test',
        currency: 'USD',
        taxId: null,
        businessCode: '483920',
        invoicePrefix: 'INV-',
        nextInvoiceNumber: 43,
        updatedAt: '',
      },
      customer: null,
      fieldConfig: base.fieldConfig,
      logoDataUri: null,
    });
    const html = renderInvoiceHtml(data);

    expect(html).toContain('<div class="business-name">Metriqo Trading &amp; Co</div>');
    expect(html).toContain('<div class="muted header-address">Shop 12, Main Road, Karachi</div>');
    expect(html).toContain('<span class="item-name">Premium Cotton Fabric &lt;xl&gt;</span>');
    // Untouched: contact details, invoice number, description, notes.
    expect(html).toContain('<a href="mailto:sales@metriqo.test">sales@metriqo.test</a>');
    expect(html).toContain('<a href="https://www.metriqo.test">www.metriqo.test</a>');
    expect(html).toContain('<span class="contact-item"><span class="contact-sep">|</span><span class="contact-text">+92 300 1234567</span></span>');
    expect(html).toContain('<div class="invoice-number">inv-42</div>');
    expect(html).toContain('<div class="customer-name">Nuts &amp; Bolts</div>');
    expect(html).toContain('keep as typed');
    // No uppercase transform on these fields in any template.
    expect(html).not.toMatch(/\.(business-name|item-name|muted)[^{]*\{[^}]*text-transform/);
  });
});

describe('renderInvoiceHtml item table layout', () => {
  /** The line-items table's header labels and its body rows. */
  const table = (html: string) => {
    const match = html.match(/<table class="items line-items">[\s\S]*?<thead>([\s\S]*?)<\/thead>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/);
    if (!match) throw new Error('line-items table not found');
    return {
      headers: [...match[1].matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((m) => m[1]),
      rows: [...match[2].matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((m) => m[1]),
      body: match[2],
    };
  };
  const cells = (row: string) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]);

  it('has exactly the columns #, Item, Rate, Amount in unit-price mode', () => {
    const html = renderInvoiceHtml(buildData('classic'));
    expect(table(html).headers).toEqual(['#', 'Item', 'Rate', 'Amount']);
    expect(html.match(/<col style/g)).toHaveLength(4);
  });

  it('has exactly the columns #, Item, Rate, Amount in total-price mode', () => {
    const data = buildData('modern');
    data.items = [{ ...weightLine, priceMode: 'total', unitPrice: 0, totalPrice: 900, subtotal: 900 }];
    expect(table(renderInvoiceHtml(data)).headers).toEqual(['#', 'Item', 'Rate', 'Amount']);
  });

  it('numbers the lines 1..n in the # column', () => {
    const data = buildData('compact');
    data.items = [1, 2, 3, 4].map((n) => ({ ...weightLine, id: `line-${n}`, itemName: `Item ${n}` }));
    const { rows } = table(renderInvoiceHtml(data));
    expect(rows.map((row) => cells(row)[0])).toEqual(['1', '2', '3', '4']);
    expect(rows[0]).toMatch(/^<td class="serial">1<\/td>/);
  });

  it('prints the item name in bold, then description, measurement and discount/tax lines', () => {
    const data = buildData('classic');
    data.fieldConfig = resolveInvoiceFieldConfig({
      invoiceTypeId: 'custom',
      customFieldKeys: ['itemName', 'description', 'sku', 'quantity', 'unit', 'weight', 'unitPrice', 'discount', 'tax'],
    });
    const { rows } = table(renderInvoiceHtml(data));
    expect(cells(rows[0])[1]).toBe(
      '<span class="item-name">Copper Wire</span>'
        + '<span class="item-desc">High-grade copper wire, 2mm</span>'
        + '<span class="item-desc">SKU CW-2 · Qty: 5 · Unit kg · Weight: 5</span>'
        + '<span class="item-desc">Discount (10%) -$10.00 · Tax (8%) +$7.20</span>',
    );
    // The rate carries the line's unit (P9): $20.00 per kg.
    expect(cells(rows[0]).slice(2)).toEqual(['<span class="rate-price">$20.00</span> <span class="rate-unit">/\u00a0kg</span>', '$97.20']);
  });

  it('adds no discount/tax line when the line has neither', () => {
    const data = buildData('classic');
    data.items = [{ ...weightLine, discountAmount: 0, taxAmount: 0, discountPercent: null, taxPercent: null, lineTotal: 100 }];
    const { body } = table(renderInvoiceHtml(data));
    expect(body).not.toContain('Discount');
    expect(body).not.toContain('Tax');
  });

  it('puts no <wbr> in money cells, and never wraps #, Rate or Amount', () => {
    const data = buildData('modern');
    data.items = [{ ...weightLine, unitPrice: 1000, discountAmount: 51394820, taxAmount: 12384.32, lineTotal: 1419384.96 }];
    const html = renderInvoiceHtml(data);
    expect(html).not.toContain('<wbr>');
    // The rate's price never wraps; its unit ("/ kg", P9) may only move whole under it if the column is too narrow.
    expect(html).toContain('<td class="num rate"><span class="rate-price">$1,000.00</span> <span class="rate-unit">/\u00a0kg</span></td>');
    expect(html).toContain('.rate-price { white-space: nowrap; }');
    expect(html).toContain('<td class="num">$1,419,384.96</td>');
    expect(html).toContain(
      'table.line-items th.num, table.line-items td.num, table.line-items th.serial, table.line-items td.serial { white-space: nowrap;',
    );
  });

  it.each(['a4', 'letter'] as const)('keeps a 4-digit amount on one line, in a column wide enough for it (%s)', (pageSize) => {
    const data = { ...buildData('classic'), pageSize };
    data.items = [{ ...weightLine, unitPrice: 1000, lineTotal: 3086.25 }];
    const html = renderInvoiceHtml(data);
    expect(html).toContain('<td class="num">$3,086.25</td>');
    const widths = [...html.matchAll(/<col style="width:([\d.]+)%" \/>/g)].map((m) => Number(m[1]));
    expect(widths).toHaveLength(4);
    const contentPx = pageSize === 'a4' ? (210 / 25.4) * 96 - 60 : 8.5 * 96 - 60;
    // "$3,086.25" at 9.5pt Arial is ~60px wide; with 12px padding the Amount column needs ~72px.
    expect((widths[3] / 100) * contentPx).toBeGreaterThan(72);
    expect(widths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
  });

  it('prints a Total Item Price line\'s price with a "Total price" note under it', () => {
    const data = buildData('compact');
    data.items = [{ ...weightLine, priceMode: 'total', unitPrice: 0, totalPrice: 900, subtotal: 900 }];
    const html = renderInvoiceHtml(data);
    expect(html).toContain('$900.00<span class="item-desc">Total price</span>');
  });
});

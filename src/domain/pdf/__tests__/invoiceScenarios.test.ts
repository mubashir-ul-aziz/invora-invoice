import { calculateLineTotal, sumInvoiceTotals, toLineCalcInput } from '@/domain/invoice/calculations';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceItemInput, type InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import { sumPayments } from '@/domain/payment/calculations';
import type { Payment } from '@/domain/payment/types';

import { buildInvoicePdfData } from '../buildInvoicePdfData';
import { rateText } from '../itemColumns';
import { renderInvoiceHtml } from '../renderInvoiceHtml';

/**
 * End-to-end invoice regression cases (PDF audit P1–P9): every figure is priced by the app's own
 * `calculateLineTotal`, summed by `sumInvoiceTotals`, and checked against values worked out by hand.
 */

function line(method: InvoiceTypeId, overrides: Partial<InvoiceItemInput>, index = 0): InvoiceItemSnapshot {
  const input: InvoiceItemInput = { ...EMPTY_INVOICE_ITEM_INPUT, itemName: `Line ${index + 1}`, pricingMethodId: method, quantity: null, ...overrides };
  const { calculatedQuantity: _unused, ...amounts } = calculateLineTotal(toLineCalcInput(input), method);
  return { ...input, id: `l${index}`, ...amounts } as InvoiceItemSnapshot;
}

function payment(amount: number, index: number): Payment {
  return {
    id: `p${index}`, invoiceId: 'inv', amount, method: 'cash', reference: null,
    paymentDate: `2026-12-${String(1 + (index % 28)).padStart(2, '0')}`, createdAt: `c${index}`,
  } as Payment;
}

function pdf(method: InvoiceTypeId, items: InvoiceItemSnapshot[], payments: Payment[] = [], extra: { notes?: string; terms?: string } = {}) {
  const totals = sumInvoiceTotals(items);
  const data = buildInvoicePdfData({
    template: 'classic',
    invoice: {
      id: 'inv', invoiceNumber: 'INV-1', customerId: 'c', customerName: 'Client', invoiceTypeId: method,
      issueDate: '2026-12-20', dueDate: null, notes: extra.notes ?? null, terms: extra.terms ?? null,
      currency: 'USD', items, createdAt: '', updatedAt: '',
    },
    totals, status: 'unpaid', payments, business: null, customer: null,
    fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: method, customFieldKeys: method === 'custom' ? ['quantity', 'unit', 'discount', 'tax'] : [] }),
    logoDataUri: null,
  });
  const html = renderInvoiceHtml(data);
  const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
  return { data, html, text, totals };
}

const cents = (amount: number) => Math.round(amount * 100);

describe('the reported screenshots, priced by the app', () => {
  it('INV-03: 8 Area lines, 10% discount and 20% tax on one, half paid', () => {
    const items = [
      { length: 3.5, width: 2.25, lengthUnit: 'm', unitPrice: 10 }, // 7.875 m² → 78.75
      { length: 1.25, width: 1.25, lengthUnit: 'm', unitPrice: 100 }, // 1.5625 m² → 156.25
      { length: 4, width: 5, lengthUnit: 'm', unitPrice: 10 }, // 20 m² → 200.00
      { length: 2.5, width: 3, lengthUnit: 'm', unitPrice: 10 }, // 7.5 m² → 75.00
      { length: 1234.5, width: 1.25, lengthUnit: 'm', unitPrice: 2 }, // 1,543.125 m² → 3,086.25
      { length: 10.5, width: 8.25, lengthUnit: 'ft', unitPrice: 3.99 }, // 86.625 ft² → 345.63375 → 345.63
      { length: 3.5, width: 2.25, lengthUnit: 'yd', unitPrice: 10, discountPercent: 10, taxPercent: 20 }, // 78.75 − 7.88 + 14.17
      { measurementMode: 'total' as const, totalMeasurement: 7.87, lengthUnit: 'mm', unitPrice: 10 }, // 78.70
    ].map((overrides, index) => line('area', overrides, index));
    expect(items.map((item) => item.lineTotal)).toEqual([78.75, 156.25, 200, 75, 3086.25, 345.63, 85.04, 78.7]);
    expect(items[6]).toMatchObject({ subtotal: 78.75, discountAmount: 7.88, taxAmount: 14.17 });

    const { text, totals, data } = pdf('area', items, [payment(2052.81, 0)]);
    expect(totals).toEqual({ subtotal: 4099.33, discountTotal: 7.88, taxTotal: 14.17, grandTotal: 4105.62 });
    expect(data.payment).toMatchObject({ amountPaid: 2052.81, remaining: 2052.81, overpaid: 0 });
    expect(text).toContain('Subtotal $4,099.33 Discount -$7.88 Tax $14.17 Total $4,105.62 Paid $2,052.81 Remaining $2,052.81');
    // A line's Amount is its own total — never the invoice total.
    items.forEach((item) => expect(item.lineTotal).not.toBe(totals.grandTotal));
  });

  it('INV-04: two Volume lines, unpaid', () => {
    const items = [
      line('volume', { length: 1.15, width: 1.15, height: 1.15, lengthUnit: 'm', unitPrice: 1000 }, 0), // 1.520875 m³ → 1,520.875 → 1,520.88
      line('volume', { length: 3.5, width: 2.25, height: 1, lengthUnit: 'yd', unitPrice: 10 }, 1), // 7.875 yd³ → 78.75
    ];
    const { text, totals, data } = pdf('volume', items);
    expect(items.map((item) => item.lineTotal)).toEqual([1520.88, 78.75]);
    expect(totals.grandTotal).toBe(1599.63);
    expect(data.payment.remaining).toBe(1599.63);
    expect(text).toContain('Volume: 1.15 × 1.15 × 1.15 = 1.520875 m³');
    expect(text).toContain('$1,000.00 / m³ $1,520.88');
  });
});

/**
 * Every pricing method, billable quantity 3 at $19.99 with 10% discount and 15% tax (tax after discount):
 * 59.97; discount 5.997 → 6.00; tax 15% of 53.97 = 8.0955 → 8.10; total 59.97 − 6.00 + 8.10 = 62.07.
 */
describe('all nine pricing methods: line amounts, discount, tax and rate unit', () => {
  it.each([
    ['general', { quantity: 3 }, '$19.99'],
    ['quantity', { quantity: 3, unit: 'pcs' }, '$19.99 / pcs'],
    ['service', { quantity: 3, unit: 'visit' }, '$19.99 / visit'],
    ['custom', { quantity: 3, unit: 'box' }, '$19.99 / box'],
    ['weight', { weight: 3, weightUnit: 'kg' }, '$19.99 / kg'],
    ['length', { length: 3, lengthUnit: 'm' }, '$19.99 / m'],
    ['time', { quantity: 3, timeUnit: 'hour' }, '$19.99 / hour'],
    ['area', { length: 1.5, width: 2, lengthUnit: 'm' }, '$19.99 / m²'],
    ['volume', { length: 1.5, width: 2, height: 1, lengthUnit: 'm' }, '$19.99 / m³'],
  ] as [InvoiceTypeId, Partial<InvoiceItemInput>, string][])('%s', (method, measurements, rate) => {
    const item = line(method, { ...measurements, unitPrice: 19.99, discountPercent: 10, taxPercent: 15 });
    expect(item).toMatchObject({ subtotal: 59.97, discountAmount: 6, taxAmount: 8.1, lineTotal: 62.07 });
    const { text, totals } = pdf(method, [item]);
    expect(totals).toEqual({ subtotal: 59.97, discountTotal: 6, taxTotal: 8.1, grandTotal: 62.07 });
    expect(rateText(item, 'USD', method)).toBe(rate);
    expect(text).toContain(`${rate} $62.07`);
    expect(text).toContain('Discount (10%) -$6.00 · Tax (15%) +$8.10');
    expect(text).toContain('Subtotal $59.97 Discount -$6.00 Tax $8.10 Total $62.07');
  });

  it('a Total Item Price line has no rate unit: its rate is the whole line', () => {
    const item = line('area', { length: 2, width: 2, lengthUnit: 'm', priceMode: 'total', totalPrice: 150, unitPrice: 0 });
    expect(rateText(item, 'USD', 'area')).toBe('$150.00');
    expect(item.lineTotal).toBe(150);
  });

  it('a line without a unit shows the rate alone', () => {
    expect(rateText(line('area', { length: 2, width: 2, lengthUnit: null, unitPrice: 5 }), 'USD', 'area')).toBe('$5.00');
  });
});

describe('totals identity over many invoices', () => {
  /** A small deterministic generator, so a failure is reproducible. */
  function random(seed: number) {
    let state = seed;
    return () => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return state / 2147483648;
    };
  }
  const methods: InvoiceTypeId[] = ['general', 'quantity', 'service', 'custom', 'weight', 'length', 'time', 'area', 'volume'];

  it('Total = Subtotal − Discount + Tax, Remaining = Total − Paid, and Paid = the Payment History sum, in exact cents', () => {
    const next = random(42);
    const twoDp = (max: number) => Math.round(next() * max * 100) / 100;
    for (let invoice = 0; invoice < 200; invoice += 1) {
      const method = methods[invoice % methods.length];
      const items = Array.from({ length: 1 + Math.floor(next() * 12) }, (_, index) =>
        line(method, {
          quantity: twoDp(50) + 0.01, weight: twoDp(50) + 0.01, length: twoDp(30) + 0.01, width: twoDp(30) + 0.01, height: twoDp(5) + 0.01,
          unitPrice: twoDp(500), discountPercent: next() < 0.4 ? twoDp(50) : null, taxPercent: next() < 0.5 ? twoDp(25) : null,
        }, index),
      );
      items.forEach((item) => expect(cents(item.lineTotal)).toBe(cents(item.subtotal) - cents(item.discountAmount) + cents(item.taxAmount)));
      const totals = sumInvoiceTotals(items);
      expect(cents(totals.grandTotal)).toBe(cents(totals.subtotal) - cents(totals.discountTotal) + cents(totals.taxTotal));
      const payments = Array.from({ length: Math.floor(next() * 4) }, (_, index) => payment(twoDp(totals.grandTotal / 2), index));
      const { data } = pdf(method, items, payments);
      expect(data.payment.amountPaid).toBe(sumPayments(data.payments));
      expect(cents(data.payment.remaining) - cents(data.payment.overpaid)).toBe(cents(totals.grandTotal) - cents(data.payment.amountPaid));
    }
  });
});

describe('decimal rounding and very large amounts', () => {
  it('rounds half-up on the exact value: 3 × $333.335 = $1,000.005 → $1,000.01', () => {
    expect(line('quantity', { quantity: 3, unitPrice: 333.335 }).lineTotal).toBe(1000.01);
  });

  it('adds payments in whole cents: $0.10 + $0.20 pays a $0.30 invoice exactly', () => {
    const { data } = pdf('general', [line('general', { quantity: 3, unitPrice: 0.1 })], [payment(0.1, 0), payment(0.2, 1)]);
    expect(data.payment).toMatchObject({ grandTotal: 0.3, amountPaid: 0.3, remaining: 0, overpaid: 0 });
  });

  it('50 lines at the price limit add up without losing a cent', () => {
    const items = Array.from({ length: 50 }, (_, index) => line('general', { quantity: 1, unitPrice: 9_999_999_999.99 }, index));
    const { text, totals } = pdf('general', items, [payment(1_234_567_890.12, 0)]);
    expect(totals.grandTotal).toBe(499_999_999_999.5);
    expect(text).toContain('Total $499,999,999,999.50');
    expect(text).toContain('Remaining $498,765,432,109.38');
  });

  it('a large quantity: 99,999,999 × $9.99 = $998,999,990.01', () => {
    expect(line('quantity', { quantity: 99_999_999, unitPrice: 9.99 }).lineTotal).toBe(998_999_990.01);
  });

  it('prints a legacy 4-decimal price exactly and prices from it: 1.5 h × $33.3333 = $50.00', () => {
    const item = line('time', { quantity: 1.5, timeUnit: 'hour', unitPrice: 33.3333 });
    const { text } = pdf('time', [item]);
    expect(item.lineTotal).toBe(50);
    expect(text).toContain('$33.3333 / hour $50.00');
  });
});

describe('payment states', () => {
  const items = [line('general', { quantity: 2, unitPrice: 50 })];

  it('fully paid: Remaining $0.00', () => {
    expect(pdf('general', items, [payment(60, 0), payment(40, 1)]).text).toContain('Total $100.00 Paid $100.00 Remaining $0.00');
  });

  it('partially paid', () => {
    expect(pdf('general', items, [payment(25.5, 0)]).text).toContain('Paid $25.50 Remaining $74.50');
  });

  it('overpaid: an Overpaid row instead of a negative Remaining', () => {
    const { text } = pdf('general', items, [payment(120, 0)]);
    expect(text).toContain('Paid $120.00 Overpaid $20.00');
    expect(text).not.toContain('Remaining');
  });
});

/**
 * The pagination contract the print engine (Android's WebView/Chromium) lays the PDF out by. Verified on rendered
 * PDFs of 1-, 8-, 11-, 20- and 40-line invoices: the summary never starts a page without the last item row above it,
 * and a short Payment History is never left alone on a page.
 */
describe('PDF pagination layout', () => {
  const items = Array.from({ length: 3 }, (_, index) => line('general', { quantity: 1, unitPrice: 10 }, index));

  it('keeps the summary in one piece, on the page of the last item row', () => {
    const { html } = pdf('general', items);
    expect(html).toMatch(/\.summary \{[^}]*break-inside: avoid;[^}]*break-before: avoid;/);
    expect(html).toContain('table.line-items tbody tr { page-break-inside: avoid; break-inside: avoid; }');
    expect(html).toContain('table.line-items thead { display: table-header-group; }');
  });

  it.each([1, 8, 9, 30])(
    'prints Payment History (%i payments) once, full width below the totals, never beside them',
    (count) => {
      const { html } = pdf('general', items, Array.from({ length: count }, (_, i) => payment(1, i)));
      const summary = html.slice(html.indexOf('<div class="summary">'), html.indexOf('<div class="totals">'));
      expect(summary).not.toContain('Payment History');
      expect(html.match(/Payment History/g)).toHaveLength(1);
      expect(html.indexOf('<div class="section payment-history">')).toBeGreaterThan(html.indexOf('<div class="totals">'));
      // Full width: the wide column set, and it may continue on the next page with its header repeated.
      expect(html).toContain('<colgroup><col style="width:16%" /><col style="width:22%" /><col style="width:42%" /><col style="width:20%" /></colgroup>');
      expect(html).toContain('table.payments thead { display: table-header-group; }');
    },
  );

  it('leaves out the Notes/Terms block entirely when both are empty, and prints only the one that is set', () => {
    expect(pdf('general', items).html).not.toContain('class="notes-terms"');
    const { html } = pdf('general', items, [], { terms: 'Net 30' });
    expect(html).toContain('class="notes-terms"');
    expect(html).toContain('Terms');
    expect(html).not.toContain('>Notes<');
  });

  it('draws a light line above Notes/Terms and above the signature', () => {
    const { html } = pdf('general', items, [], { notes: 'Thanks' });
    expect(html).toMatch(/\.notes-terms \{[^}]*border-top: 1px solid #ddd;/);
    expect(html).toMatch(/\.signature-block \{[^}]*border-top: 1px solid #ddd;/);
  });

  it('prints Notes and Terms in one full-width row of two equal columns, 10px apart', () => {
    const { html } = pdf('general', items, [], { notes: 'Thanks', terms: 'Net 30' });
    expect(html).toMatch(/\.notes-terms \{ display: flex; gap: 10px; width: 100%;/);
    expect(html).toMatch(/\.notes-terms > div \{ flex: 1 1 0; min-width: 0;/);
  });
});

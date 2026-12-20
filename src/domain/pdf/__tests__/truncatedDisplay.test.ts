import { calculateLineTotal, sumInvoiceTotals, toLineCalcInput } from '@/domain/invoice/calculations';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceItemInput, type InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';

import { buildInvoicePdfData } from '../buildInvoicePdfData';
import { renderInvoiceHtml } from '../renderInvoiceHtml';

function pdf(method: InvoiceTypeId, overrides: Partial<InvoiceItemInput>) {
  const input: InvoiceItemInput = {
    ...EMPTY_INVOICE_ITEM_INPUT,
    itemName: 'Line',
    pricingMethodId: method,
    quantity: null,
    unitPrice: 10.009, // saved before inputs were limited to 2 decimals
    discountPercent: 10,
    taxPercent: 20,
    ...overrides,
  };
  const { calculatedQuantity: _unused, ...amounts } = calculateLineTotal(toLineCalcInput(input), method);
  const item = { ...input, id: 'l1', ...amounts } as InvoiceItemSnapshot;
  const totals = sumInvoiceTotals([item]);
  const html = renderInvoiceHtml(
    buildInvoicePdfData({
      template: 'classic',
      invoice: {
        id: 'inv', invoiceNumber: 'INV-1', customerId: 'c', customerName: 'Client', invoiceTypeId: method,
        issueDate: '2026-11-16', dueDate: null, notes: null, terms: null, currency: 'USD', items: [item], createdAt: '', updatedAt: '',
      },
      totals,
      status: 'unpaid',
      payments: [],
      business: null,
      customer: null,
      fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: method, customFieldKeys: method === 'custom' ? ['quantity', 'discount', 'tax'] : [] }),
      logoDataUri: null,
    }),
  );
  // Visible text only: the stylesheet has its own decimals.
  const text = html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
  return { text, totals };
}

/**
 * Every invoice type prints at most 2 decimals, truncated (TC-INV-024). Totals are worked out by hand from the full
 * values: 7.875 × 10.009 = 78.820875 → 78.82; −10% = 7.88; +20% of 70.94 = 14.19; total 85.13. Pricing from the
 * printed 7.87 × 10.00 instead would give 78.70.
 *
 * The one stored value printed in full is the legacy unit price itself ("$10.009", P8): it is what the line is
 * priced from, so the Rate never hides digits. Measurements and every money amount keep 2 decimals.
 */
describe('PDF numbers are truncated to 2 decimals, totals priced from the exact values', () => {
  it.each([
    ['general', { quantity: 7.875 }],
    ['quantity', { quantity: 7.875 }],
    ['weight', { weight: 7.875, weightUnit: 'kg' }],
    ['length', { length: 7.875, lengthUnit: 'm' }],
    ['time', { quantity: 7.875, timeUnit: 'hour' }],
    ['service', { quantity: 7.875 }],
    ['custom', { quantity: 7.875 }],
  ] as [InvoiceTypeId, Partial<InvoiceItemInput>][])('%s %p', (method, overrides) => {
    const { text, totals } = pdf(method, overrides);
    expect(totals).toEqual({ subtotal: 78.82, discountTotal: 7.88, taxTotal: 14.19, grandTotal: 85.13 });
    expect(text).toContain('7.87');
    expect(text).toContain('$10.009');
    expect(text).toContain('$78.82');
    expect(text).toContain('-$7.88');
    expect(text).toContain('$14.19');
    expect(text).toContain('$85.13');
    expect(text.replace('$10.009', '')).not.toMatch(/\d\.\d{3}/);
  });
});

/**
 * The one exception: an AREA/VOLUME result prints exactly as it is priced ("7.875 m²", not "7.87 m²"), so the
 * customer can check measurement × price. Everything else on the line keeps 2 decimals.
 */
describe('PDF prints the exact AREA/VOLUME result it priced', () => {
  it.each([
    ['area', { length: 3.5, width: 2.25, lengthUnit: 'm' }, 'Area: 3.5 × 2.25 = 7.875 m²'],
    ['area', { length: 3.5, width: 2.25, lengthUnit: 'm', measurementMode: 'total', totalMeasurement: 7.875 }, 'Area: 7.875 m²'],
    ['volume', { length: 3.5, width: 2.25, height: 1, lengthUnit: 'm' }, 'Volume: 3.5 × 2.25 × 1 = 7.875 m³'],
  ] as [InvoiceTypeId, Partial<InvoiceItemInput>, string][])('%s %p', (method, overrides, measurement) => {
    const { text, totals } = pdf(method, overrides);
    expect(totals).toEqual({ subtotal: 78.82, discountTotal: 7.88, taxTotal: 14.19, grandTotal: 85.13 });
    expect(text).toContain(measurement);
    expect(text).toContain('$10.009');
    expect(text).toContain('$78.82');
    expect(text).toContain('$85.13');
    // Only the measurement and the stored legacy unit price have more than 2 decimals.
    expect(text.replace(/7\.875 m[²³]/g, '').replace('$10.009', '')).not.toMatch(/\d\.\d{3}/);
  });

  it('the reported case: 3.5 m × 2.25 m at $10 prints 7.875 m² and $78.75', () => {
    const { text } = pdf('area', { length: 3.5, width: 2.25, lengthUnit: 'm', unitPrice: 10, discountPercent: null, taxPercent: null });
    expect(text).toContain('Area: 3.5 × 2.25 = 7.875 m²');
    expect(text).toContain('$78.75');
    expect(text).not.toContain('7.87 m²');
  });

  it('a 6-decimal volume prints in full: Volume: 1.25 × 1.25 × 1.25 = 1.953125 m³', () => {
    const { text, totals } = pdf('volume', { length: 1.25, width: 1.25, height: 1.25, lengthUnit: 'm', unitPrice: 100, discountPercent: null, taxPercent: null });
    expect(text).toContain('Volume: 1.25 × 1.25 × 1.25 = 1.953125 m³');
    expect(totals.grandTotal).toBe(195.31); // 1.953125 × 100 = 195.3125
  });
});

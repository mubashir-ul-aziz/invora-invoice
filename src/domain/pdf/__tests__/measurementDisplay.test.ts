import { sumInvoiceTotals } from '@/domain/invoice/calculations';
import type { InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';

import { buildInvoicePdfData } from '../buildInvoicePdfData';
import { getPdfItemColumns } from '../itemColumns';
import { renderInvoiceHtml } from '../renderInvoiceHtml';
import type { InvoiceTemplate } from '../types';

const line = (overrides: Partial<InvoiceItemSnapshot>): InvoiceItemSnapshot => ({
  id: 'line',
  itemId: null,
  itemName: 'Floor',
  description: null,
  sku: null,
  quantity: null,
  unit: null,
  weight: null,
  length: null,
  width: null,
  height: null,
  lengthUnit: 'm',
  unitPrice: 10,
  discountPercent: 5,
  taxPercent: 20,
  subtotal: 1440,
  discountAmount: 72,
  taxAmount: 273.6,
  lineTotal: 1641.6,
  ...overrides,
});

const AREA_LINES: InvoiceItemSnapshot[] = [
  line({ id: 'calc', itemName: 'Calculated floor', pricingMethodId: 'area', length: 12, width: 12, measurementMode: 'calculate' }),
  // Enter Total, with earlier Calculate inputs (77 × 88) still stored for switching back.
  line({ id: 'direct', itemName: 'Direct floor', pricingMethodId: 'area', length: 77, width: 88, measurementMode: 'total', totalMeasurement: 144 }),
];

const VOLUME_LINES: InvoiceItemSnapshot[] = [
  line({ id: 'calc', itemName: 'Calculated slab', pricingMethodId: 'volume', length: 2, width: 3, height: 4, measurementMode: 'calculate', unitPrice: 50, subtotal: 1200, discountAmount: 60, taxAmount: 228, lineTotal: 1368 }),
  line({ id: 'direct', itemName: 'Direct slab', pricingMethodId: 'volume', length: 55, width: 66, height: 33, measurementMode: 'total', totalMeasurement: 24, unitPrice: 50, subtotal: 1200, discountAmount: 60, taxAmount: 228, lineTotal: 1368 }),
];

function html(template: InvoiceTemplate, invoiceTypeId: InvoiceTypeId, items: InvoiceItemSnapshot[]): string {
  return renderInvoiceHtml(
    buildInvoicePdfData({
      template,
      invoice: {
        id: 'inv',
        invoiceNumber: 'INV-483920-7',
        customerId: 'c',
        customerName: 'Client',
        invoiceTypeId,
        issueDate: '2026-11-16',
        dueDate: null,
        notes: null,
        terms: null,
        currency: 'USD',
        items,
        createdAt: '',
        updatedAt: '',
      },
      totals: sumInvoiceTotals(items),
      status: 'unpaid',
      payments: [],
      business: null,
      customer: null,
      fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId, customFieldKeys: [] }),
      logoDataUri: null,
    }),
  );
}

/** The item table's body — where line measurements render (CSS and totals contain unrelated digits). */
function itemRows(out: string): string {
  const match = out.match(/<table class="items line-items">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/);
  if (!match) throw new Error('item table not found');
  return match[1];
}

describe.each(['classic', 'modern', 'compact'] as const)('%s PDF template', (template) => {
  it('shows an Area line’s breakdown when calculated, and only the total when entered directly', () => {
    const out = html(template, 'area', AREA_LINES);
    const rows = itemRows(out);
    expect(rows).toContain('>Area: 12 × 12 = 144 m²<');
    expect(rows).toContain('>Area: 144 m²<');
    // Never the direct line's stale/hidden dimensions, and no empty dimension cells.
    expect(rows).not.toMatch(/77|88/);
    expect(out).not.toMatch(/<th[^>]*>(Length|Width)<\/th>/);
    // Discount, tax and totals layout are unchanged.
    expect(out).toContain('$2,880.00'); // subtotal
    expect(out).toContain('-$144.00'); // discount
    expect(out).toContain('$547.20'); // tax
    expect(out).toContain('$3,283.20'); // total
    expect(out).toContain('INV-483920-7');
  });

  it('shows a Volume line’s breakdown when calculated, and only the total when entered directly', () => {
    const out = html(template, 'volume', VOLUME_LINES);
    const rows = itemRows(out);
    expect(rows).toContain('>Volume: 2 × 3 × 4 = 24 m³<');
    expect(rows).toContain('>Volume: 24 m³<');
    expect(rows).not.toMatch(/55|66|33/);
  });

  it('keeps single-measurement methods exactly as before (e.g. Weight "25 kg")', () => {
    const weight = line({ pricingMethodId: 'weight', weight: 25, weightUnit: 'kg', lengthUnit: null, measurementMode: 'total' });
    expect(html(template, 'weight', [weight])).toContain('>Weight: 25 kg<');
  });
});

describe('PDF columns (shared by the generated PDF and the in-app PDF preview)', () => {
  it('renders the measurement cell from the same description the app shows', () => {
    const columns = getPdfItemColumns(resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] }));
    const measurement = columns.find((column) => column.key === 'measurement')!;
    expect(measurement.label).toBe('Area');
    expect(measurement.render(AREA_LINES[0], 'USD')).toBe('12 m × 12 m = 144 m²');
    expect(measurement.render(AREA_LINES[1], 'USD')).toBe('144 m²');
    // No separate dimension columns that could show empty or stale values.
    expect(columns.map((column) => column.key)).not.toEqual(expect.arrayContaining(['length']));
  });
});

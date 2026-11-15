import type { BusinessProfile } from '@/domain/business/types';
import type { Customer } from '@/domain/customer/types';
import { sumInvoiceTotals } from '@/domain/invoice/calculations';
import type { Invoice, InvoiceItemSnapshot } from '@/domain/invoice/types';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { Payment } from '@/domain/payment/types';

import { buildInvoicePdfData } from '../buildInvoicePdfData';

const line: InvoiceItemSnapshot = {
  id: 'line-1',
  itemId: null,
  itemName: 'Steel Pipe',
  description: null,
  sku: null,
  quantity: 1,
  unit: 'pcs',
  weight: null,
  length: null,
  width: null,
  height: null,
  unitPrice: 1000,
  discountPercent: null,
  taxPercent: null,
  subtotal: 1000,
  discountAmount: 0,
  taxAmount: 0,
  lineTotal: 1000,
};

const invoice: Invoice = {
  id: 'inv-1',
  invoiceNumber: 'INV-1',
  customerId: 'cust-1',
  customerName: 'Acme Corp (snapshot)',
  invoiceTypeId: 'general',
  issueDate: '2026-01-01',
  dueDate: '2026-01-31',
  notes: 'Thanks for your business.',
  terms: 'Net 30',
  items: [line],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const business: BusinessProfile = {
  id: 'default',
  businessName: 'Metriqo Supplies',
  logoUri: null,
  address: '123 Main St',
  phone: '555-1234',
  email: 'hello@metriqo.test',
  website: 'https://metriqo.test',
  currency: 'USD',
  taxId: 'TAX-1',
  businessCode: '483920',
  invoicePrefix: 'INV-',
  nextInvoiceNumber: 2,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const customer: Customer = {
  id: 'cust-1',
  name: 'Acme Corp',
  phone: '555-5678',
  email: 'billing@acme.test',
  website: 'https://acme-corp.test',
  address: '456 Side St',
  notes: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const fieldConfig = resolveInvoiceFieldConfig({ invoiceTypeId: 'general', customFieldKeys: [] });

describe('buildInvoicePdfData', () => {
  it('assembles the brief\'s worked example: $1,000 invoice, $300 + $200 paid -> $500 remaining', () => {
    const totals = sumInvoiceTotals([line]);
    const payments: Payment[] = [
      { id: 'p1', invoiceId: 'inv-1', invoiceNumber: 'INV-1', customerId: 'cust-1', customerName: 'Acme Corp', amount: 300, paymentDate: '2026-01-05', method: 'cash', reference: null, notes: null, createdAt: '', updatedAt: '' },
      { id: 'p2', invoiceId: 'inv-1', invoiceNumber: 'INV-1', customerId: 'cust-1', customerName: 'Acme Corp', amount: 200, paymentDate: '2026-01-10', method: 'card', reference: null, notes: null, createdAt: '', updatedAt: '' },
    ];

    const data = buildInvoicePdfData({
      template: 'classic',
      invoice,
      totals,
      status: 'partial',
      payments,
      business,
      customer,
      fieldConfig,
      logoDataUri: null,
    });

    expect(data.payment.amountPaid).toBe(500);
    expect(data.payment.remaining).toBe(500);
    expect(data.payment.overpaid).toBe(0);
    expect(data.totals.grandTotal).toBe(1000);
    expect(data.business.businessName).toBe('Metriqo Supplies');
    expect(data.customer.name).toBe('Acme Corp');
    expect(data.customer.website).toBe('https://acme-corp.test');
    expect(data.invoiceNumber).toBe('INV-1');
    expect(data.statusLabel).toBe('Partial');
    expect(data.items).toEqual(invoice.items);
    expect(data.payments).toEqual([
      { paymentDate: '2026-01-05', methodLabel: 'Cash', reference: null, amount: 300 },
      { paymentDate: '2026-01-10', methodLabel: 'Card', reference: null, amount: 200 },
    ]);
  });

  it('sorts the payment history oldest-first regardless of the order payments were passed in', () => {
    const totals = sumInvoiceTotals([line]);
    const payments: Payment[] = [
      { id: 'p2', invoiceId: 'inv-1', invoiceNumber: 'INV-1', customerId: 'cust-1', customerName: 'Acme Corp', amount: 200, paymentDate: '2026-01-10', method: 'card', reference: 'REF-2', notes: null, createdAt: '', updatedAt: '' },
      { id: 'p1', invoiceId: 'inv-1', invoiceNumber: 'INV-1', customerId: 'cust-1', customerName: 'Acme Corp', amount: 300, paymentDate: '2026-01-05', method: 'cash', reference: 'REF-1', notes: null, createdAt: '', updatedAt: '' },
    ];

    const data = buildInvoicePdfData({
      template: 'classic',
      invoice,
      totals,
      status: 'partial',
      payments,
      business,
      customer,
      fieldConfig,
      logoDataUri: null,
    });

    expect(data.payments.map((p) => p.paymentDate)).toEqual(['2026-01-05', '2026-01-10']);
    expect(data.payments.map((p) => p.reference)).toEqual(['REF-1', 'REF-2']);
  });

  it("uses the invoice's own saved currency over the business's current one", () => {
    const data = buildInvoicePdfData({
      template: 'classic',
      invoice: { ...invoice, currency: 'EUR' },
      totals: sumInvoiceTotals([line]),
      status: 'unpaid',
      payments: [],
      business,
      customer: null,
      fieldConfig,
      logoDataUri: null,
    });

    expect(data.currency).toBe('EUR');
  });

  it('falls back to a placeholder business name and the invoice\'s own customer-name snapshot when both are missing', () => {
    const totals = sumInvoiceTotals([line]);
    const data = buildInvoicePdfData({
      template: 'modern',
      invoice,
      totals,
      status: 'unpaid',
      payments: [],
      business: null,
      customer: null,
      fieldConfig,
      logoDataUri: null,
    });

    expect(data.business.businessName).toBe('Your Business');
    expect(data.customer.name).toBe('Acme Corp (Snapshot)');
    expect(data.currency).toBe('USD');
    expect(data.payment.amountPaid).toBe(0);
    expect(data.payment.remaining).toBe(1000);
  });

  it('never re-derives the invoice items — prints the frozen snapshot values (already-capitalized names stay as-is)', () => {
    const totals = sumInvoiceTotals([line]);
    const data = buildInvoicePdfData({
      template: 'compact',
      invoice,
      totals,
      status: 'unpaid',
      payments: [],
      business,
      customer,
      fieldConfig,
      logoDataUri: null,
    });
    expect(data.items).toEqual([line]);
  });
  it('capitalizes business / customer names and addresses and item names for print only — inputs and other fields untouched', () => {
    const rawLine: InvoiceItemSnapshot = { ...line, itemName: 'premium cotton fabric', description: 'soft weave', sku: 'sku-a1', unit: 'mtr' };
    const rawInvoice: Invoice = { ...invoice, invoiceNumber: 'inv-0042', items: [rawLine], notes: 'thanks', terms: 'net 30' };
    const rawBusiness: BusinessProfile = {
      ...business,
      businessName: 'metriqo trading',
      address: 'shop 12, main road, karachi',
      email: 'sales@metriqo.test',
      website: 'www.metriqo.test',
      phone: '+92 300 1234567',
      taxId: 'ntn-1',
    };
    const before = JSON.stringify({ rawInvoice, rawBusiness, customer });
    const totals = sumInvoiceTotals([rawLine]);
    const data = buildInvoicePdfData({
      template: 'modern',
      invoice: rawInvoice,
      totals,
      status: 'unpaid',
      payments: [],
      business: rawBusiness,
      customer: { ...customer, name: 'acme corp', address: '456 side st' },
      fieldConfig,
      logoDataUri: null,
    });

    expect(data.business.businessName).toBe('Metriqo Trading');
    expect(data.business.address).toBe('Shop 12, Main Road, Karachi');
    expect(data.items[0].itemName).toBe('Premium Cotton Fabric');

    // Everything else is exactly as stored.
    expect(data.business.email).toBe('sales@metriqo.test');
    expect(data.business.website).toBe('www.metriqo.test');
    expect(data.business.phone).toBe('+92 300 1234567');
    expect(data.business.taxId).toBe('ntn-1');
    expect(data.invoiceNumber).toBe('inv-0042');
    expect(data.customer.name).toBe('Acme Corp');
    expect(data.customer.address).toBe('456 Side St');
    expect(data.customer.email).toBe('billing@acme.test');
    expect(data.customer.phone).toBe('555-5678');
    expect(data.customer.website).toBe('https://acme-corp.test');
    expect(data.items[0]).toEqual({ ...rawLine, itemName: 'Premium Cotton Fabric' });
    expect(data.totals).toBe(totals);

    // The source records (what SQLite/forms/screens hold) are never mutated.
    expect(JSON.stringify({ rawInvoice, rawBusiness, customer })).toBe(before);
  });

  it('keeps a missing business address null and still falls back for an empty business name', () => {
    const totals = sumInvoiceTotals([line]);
    const data = buildInvoicePdfData({
      template: 'classic',
      invoice,
      totals,
      status: 'unpaid',
      payments: [],
      business: { ...business, businessName: '', address: null },
      customer,
      fieldConfig,
      logoDataUri: null,
    });
    expect(data.business.businessName).toBe('Your Business');
    expect(data.business.address).toBeNull();
  });
});

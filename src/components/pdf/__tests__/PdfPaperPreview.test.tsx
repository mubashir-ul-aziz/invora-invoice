import { render, within } from '@testing-library/react-native';
import React from 'react';

import { keepSignsWithAmounts, PdfPaperPreview } from '@/components/pdf/PdfPaperPreview';
import { calculateLineTotal, sumInvoiceTotals, toLineCalcInput } from '@/domain/invoice/calculations';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceItemInput, type InvoiceItemSnapshot } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import { buildInvoicePdfData } from '@/domain/pdf/buildInvoicePdfData';
import { getPdfItemDetailLines, PDF_ITEM_TABLE_COLUMNS, rateText } from '@/domain/pdf/itemColumns';
import { renderInvoiceHtml } from '@/domain/pdf/renderInvoiceHtml';
import type { Payment } from '@/domain/payment/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';

function line(method: InvoiceTypeId, index: number, overrides: Partial<InvoiceItemInput>): InvoiceItemSnapshot {
  const input: InvoiceItemInput = { ...EMPTY_INVOICE_ITEM_INPUT, pricingMethodId: method, quantity: null, ...overrides };
  const { calculatedQuantity: _unused, ...amounts } = calculateLineTotal(toLineCalcInput(input), method);
  return { ...input, id: `l${index}`, ...amounts } as InvoiceItemSnapshot;
}

function payment(amount: number, index: number): Payment {
  return {
    id: `p${index}`,
    invoiceId: 'inv',
    amount,
    method: 'cash',
    paymentDate: `2026-12-${String(10 + index).padStart(2, '0')}`,
    reference: index ? `REF-${index}` : null,
    createdAt: `c${index}`,
  } as Payment;
}

/** The screenshot invoice (INV-03): 8 AREA lines, one with 10% discount and 20% tax, half paid. */
function inv03Args(options: { notes?: string | null; terms?: string | null; payments?: number[] } = {}) {
  const items = [
    { itemName: 'It 1', length: 3.5, width: 2.25, lengthUnit: 'm', unitPrice: 10 },
    { itemName: 'Item 05', length: 1234.5, width: 1.25, lengthUnit: 'm', unitPrice: 2 },
    { itemName: 'Item 06', length: 10.5, width: 8.25, lengthUnit: 'ft', unitPrice: 3.99 },
    { itemName: 'Item 07', length: 3.5, width: 2.25, lengthUnit: 'yd', unitPrice: 10, discountPercent: 10, taxPercent: 20 },
    { itemName: 'Item 08', measurementMode: 'total' as const, totalMeasurement: 7.87, lengthUnit: 'mm', unitPrice: 10 },
  ].map((overrides, index) => line('area', index, overrides));
  const totals = sumInvoiceTotals(items);
  const payments = (options.payments ?? [1797.88]).map(payment);
  return {
    template: 'classic',
    invoice: {
      id: 'inv', invoiceNumber: 'INV-03', customerId: 'c', customerName: 'Cs 1', invoiceTypeId: 'area',
      issueDate: '2026-12-20', dueDate: '2027-01-20', notes: options.notes ?? null, terms: options.terms ?? null,
      currency: 'USD', items, createdAt: '', updatedAt: '',
    },
    totals,
    status: 'partial',
    payments,
    business: {
      businessName: 'Business Name', address: 'Business Address', phone: '7412508963', email: 'email@g.com',
      website: 'websites.co', taxId: 'VAT 1234567890', bankAccountNumber: 'IBAN 5778999', currency: 'USD',
    } as never,
    customer: { name: 'Cs 1', address: 'Customer Address', phone: '1470856392', email: 'billing@c.com', website: null } as never,
    fieldConfig: resolveInvoiceFieldConfig({ invoiceTypeId: 'area', customFieldKeys: [] }),
    logoDataUri: null,
  } satisfies Parameters<typeof buildInvoicePdfData>[0];
}

function inv03(options: Parameters<typeof inv03Args>[0] = {}) {
  return buildInvoicePdfData(inv03Args(options));
}

/** Visible text of the generated PDF (tags and stylesheet stripped, entities and non-breaking spaces normalised). */
function pdfText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ');
}

describe('keepSignsWithAmounts', () => {
  it('glues a leading + or - to its amount, never a hyphen inside a word', () => {
    expect(keepSignsWithAmounts('Discount (10%) -$10.00 · Tax (5%) +$4.50')).toBe('Discount (10%) -\u2060$10.00 · Tax (5%) +\u2060$4.50');
    expect(keepSignsWithAmounts('SKU ABC-12 · Qty: 3')).toBe('SKU ABC-12 · Qty: 3');
  });
});

describe('PdfPaperPreview matches the generated PDF', () => {
  it('prints the same four item columns, item details, rate (with unit) and amount as the PDF', async () => {
    const data = inv03();
    const view = await render(<PdfPaperPreview data={data} />);
    const items = within(view.getByTestId('pdf-preview-items'));
    PDF_ITEM_TABLE_COLUMNS.forEach((column) => expect(items.getByText(column.label)).toBeTruthy());

    const html = pdfText(renderInvoiceHtml(data));
    const details = getPdfItemDetailLines(data.fieldConfig, data.items, data.currency);
    data.items.forEach((item, index) => {
      const row = within(view.getByTestId(`pdf-preview-line-${item.id}`));
      expect(row.getByText(String(index + 1))).toBeTruthy();
      expect(row.getByText(item.itemName)).toBeTruthy();
      details(item).forEach((text) => {
        expect(row.getByText(keepSignsWithAmounts(text))).toBeTruthy();
        expect(html).toContain(text);
      });
      const rate = rateText(item, data.currency, 'area');
      expect(view.getByTestId(`pdf-preview-rate-${item.id}`).props.children).toBe(rate);
      expect(html).toContain(rate);
      const amount = view.getByTestId(`pdf-preview-amount-${item.id}`).props.children;
      expect(html).toContain(amount);
    });
    // Spot checks against the hand-worked screenshot values.
    expect(view.getByTestId('pdf-preview-rate-l1').props.children).toBe('$2.00 / m²');
    expect(view.getByTestId('pdf-preview-amount-l1').props.children).toBe('$3,086.25');
    expect(view.getByTestId('pdf-preview-rate-l2').props.children).toBe('$3.99 / ft²');
    expect(view.getByTestId('pdf-preview-rate-l4').props.children).toBe('$10.00 / mm²');
    expect(within(view.getByTestId('pdf-preview-line-l3')).getByText('Discount (10%) -\u2060$7.88 · Tax (20%) +\u2060$14.17')).toBeTruthy();
  });

  it('shows every header, Bill To and Details field the PDF prints', async () => {
    const data = inv03();
    const view = await render(<PdfPaperPreview data={data} />);
    const html = pdfText(renderInvoiceHtml(data));
    for (const text of ['Business Name', 'Business Address', 'INV-03', 'Partial', 'Cs 1', 'Customer Address']) {
      expect(view.getByText(text)).toBeTruthy();
      expect(html).toContain(text);
    }
    const business = within(view.getByTestId('pdf-preview-business-contact'));
    for (const text of ['7412508963', 'email@g.com', 'websites.co']) expect(business.getByText(text)).toBeTruthy();
    // One "|" per item: the one starting each line is clipped away, so none dangles at a line's start or end.
    expect(business.getAllByText('|')).toHaveLength(3);
    const customer = within(view.getByTestId('pdf-preview-customer-contact'));
    for (const text of ['1470856392', 'billing@c.com']) expect(customer.getByText(text)).toBeTruthy();
    expect(customer.getAllByText('|')).toHaveLength(2);
    expect(view.getByTestId('pdf-preview-tax-id').props.children).toEqual(['Tax ID: ', 'VAT 1234567890']);
    expect(html).toContain('Tax ID: VAT 1234567890');
    // An invoice from before payment methods: the legacy bank number is in the How to Pay box, not the header.
    expect(view.queryByTestId('pdf-preview-bank-account')).toBeNull();
    const pay = within(view.getByTestId('pdf-preview-payment-details'));
    expect(pay.getByText('Bank')).toBeTruthy();
    expect(pay.getByText('Account Number: IBAN 5778999')).toBeTruthy();
    expect(html).toContain('Account Number: IBAN 5778999');
    for (const text of [`Invoice date: ${formatDisplayDate('2026-12-20')}`, `Due date: ${formatDisplayDate('2027-01-20')}`]) {
      expect(view.getByText(text)).toBeTruthy();
      expect(html).toContain(text);
    }
  });

  it('shows the same totals, payment summary and Payment History as the PDF', async () => {
    const data = inv03();
    const view = await render(<PdfPaperPreview data={data} />);
    const html = pdfText(renderInvoiceHtml(data));
    // 78.75 + 3,086.25 + 345.63 + 78.75 + 78.70 = 3,668.08; −7.88 + 14.17 = 3,674.37; paid 1,797.88.
    const totals = within(view.getByTestId('pdf-preview-totals'));
    for (const [label, value] of [
      ['Subtotal', '$3,668.08'],
      ['Discount', '-$7.88'],
      ['Tax', '$14.17'],
      ['Total', '$3,674.37'],
      ['Paid', '$1,797.88'],
      ['Remaining', '$1,876.49'],
    ]) {
      expect(totals.getByText(label)).toBeTruthy();
      expect(totals.getByText(value)).toBeTruthy();
      expect(html).toContain(`${label} ${value}`);
    }
    const history = within(view.getByTestId('pdf-preview-payment-history'));
    expect(history.getByText('Payment History')).toBeTruthy();
    expect(history.getByText('Cash')).toBeTruthy();
    expect(history.getByText('$1,797.88')).toBeTruthy();
  });

  it('shows the same How to Pay box as the PDF, with a QR code for a payment link and the invoice number as reference', async () => {
    const data = buildInvoicePdfData({
      ...inv03Args(),
      invoice: {
        ...inv03Args().invoice,
        paymentMethods: [
          { id: 'pm1', type: 'bank', providerName: 'Meezan Bank', accountHolder: 'Ali Traders', accountId: '0123456789', extraDetails: 'IBAN: PK36MEZN0001230123456789', paymentLink: null, instructions: null },
          { id: 'pm2', type: 'paypal', providerName: 'PayPal', accountHolder: null, accountId: 'pay@ali.test', extraDetails: null, paymentLink: 'https://paypal.me/ali', instructions: 'Add the invoice number' },
        ],
      },
    });
    const view = await render(<PdfPaperPreview data={data} />);
    const html = pdfText(renderInvoiceHtml(data));
    const pay = within(view.getByTestId('pdf-preview-payment-details'));
    for (const text of [
      'Meezan Bank',
      'Account Holder: Ali Traders',
      'Account Number: 0123456789',
      'IBAN: PK36MEZN0001230123456789',
      'PayPal',
      'PayPal Email: pay@ali.test',
      'Pay online: https://paypal.me/ali',
      'Add the invoice number',
      'Reference: INV-03',
    ]) {
      expect(pay.getByText(text)).toBeTruthy();
      expect(html).toContain(text);
    }
    // Only the method with a payment link has a QR code, in the preview and on the PDF.
    expect(view.queryByTestId('pdf-preview-payment-qr-0')).toBeNull();
    expect(view.getByTestId('pdf-preview-payment-qr-1')).toBeTruthy();
    expect(renderInvoiceHtml(data).match(/<div class="pay-qr"><svg/g)).toHaveLength(1);
    // The legacy number is not shown once the invoice has its own payment methods.
    expect(html).not.toContain('IBAN 5778999');
  });

  it('shows "Overpaid" instead of Remaining, like the PDF', async () => {
    const data = inv03({ payments: [3000, 700] });
    const view = await render(<PdfPaperPreview data={data} />);
    expect(view.queryByTestId('pdf-preview-remaining')).toBeNull();
    expect(within(view.getByTestId('pdf-preview-overpaid')).getByText('$25.63')).toBeTruthy();
    expect(pdfText(renderInvoiceHtml(data))).toContain('Overpaid $25.63');
  });

  it('leaves out Notes, Terms and Payment History when the invoice has none, like the PDF', async () => {
    const data = inv03({ payments: [] });
    const view = await render(<PdfPaperPreview data={data} />);
    expect(view.queryByText('Notes')).toBeNull();
    expect(view.queryByText('Terms')).toBeNull();
    expect(view.queryByTestId('pdf-preview-payment-history')).toBeNull();
    const html = renderInvoiceHtml(data);
    expect(html).not.toContain('notes-terms">');
    expect(html).not.toContain('Payment History');
  });

  it('shows Notes and Terms when present', async () => {
    const view = await render(<PdfPaperPreview data={inv03({ notes: 'Thanks!', terms: 'Net 30' })} />);
    expect(view.getByText('Notes')).toBeTruthy();
    expect(view.getByText('Thanks!')).toBeTruthy();
    expect(view.getByText('Terms')).toBeTruthy();
    expect(view.getByText('Net 30')).toBeTruthy();
  });
});


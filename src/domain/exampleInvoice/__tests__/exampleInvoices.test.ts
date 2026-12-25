import { ALL_FIELD_KEYS } from '@/domain/invoiceType/fieldCatalog';
import { INVOICE_TYPE_IDS } from '@/domain/invoiceType/invoiceTypeRegistry';
import { LENGTH_UNITS, TIME_UNITS, WEIGHT_UNITS } from '@/domain/invoiceType/units';
import { PAYMENT_METHOD_OPTIONS } from '@/domain/payment/types';
import { PAYMENT_METHOD_TYPES } from '@/domain/paymentMethod/types';
import { renderInvoiceHtml } from '@/domain/pdf/renderInvoiceHtml';

import { EXAMPLE_INVOICE_FLAG, getExampleInvoice, getExampleInvoices } from '../exampleInvoices';

const TODAY = '2026-12-26';
const examples = getExampleInvoices({ today: TODAY });
const allItems = examples.flatMap((example) => example.data.items);

describe('example invoices', () => {
  it('has exactly one example per invoice type', () => {
    expect(examples.map((example) => example.typeId)).toEqual(INVOICE_TYPE_IDS);
  });

  it.each([
    ['general', 584, 'paid', [200, 200, 184], 0],
    ['quantity', 1068, 'partial', [300, 200], 568],
    ['weight', 484, 'paid', [284, 200], 0],
    ['length', 873, 'overdue', [200, 173], 500],
    ['area', 1532, 'partial', [500, 300, 200], 532],
    ['volume', 1053, 'partial', [200, 253], 600],
    ['time', 2255, 'partial', [1000, 500], 755],
    ['service', 933, 'paid', [500, 433], 0],
    ['custom', 1742, 'cancelled', [300, 200], 1242],
  ] as const)('%s: total %d, %s', (typeId, total, status, payments, remaining) => {
    const example = getExampleInvoice(typeId, { today: TODAY })!;
    expect(example.data.totals.grandTotal).toBe(total);
    expect(example.status).toBe(status);
    expect(example.data.payments.map((payment) => payment.amount)).toEqual(payments);
    expect(example.data.payment.remaining).toBe(remaining);
  });

  it('shows all four measurement and price mode combinations, and every discount/tax combination, on each', () => {
    for (const { data } of examples) {
      expect(data.items.map((item) => [item.measurementMode, item.priceMode, !!item.discountAmount, !!item.taxAmount])).toEqual([
        ['calculate', 'unit', false, false],
        ['total', 'unit', true, false],
        ['calculate', 'total', false, true],
        ['total', 'total', true, true],
      ]);
    }
  });

  it('uses every weight, length and time unit, and every field', () => {
    const used = (key: 'weightUnit' | 'lengthUnit' | 'timeUnit') => new Set(allItems.map((item) => item[key]).filter(Boolean));
    expect(used('weightUnit')).toEqual(new Set(WEIGHT_UNITS.map((unit) => unit.value)));
    expect(used('lengthUnit')).toEqual(new Set(LENGTH_UNITS.map((unit) => unit.value)));
    expect(used('timeUnit')).toEqual(new Set(TIME_UNITS.map((unit) => unit.value)));
    expect(new Set(examples.flatMap(({ data }) => data.fieldConfig.fields.map((field) => field.key)))).toEqual(new Set(ALL_FIELD_KEYS));
  });

  it('shows three payment methods on each, at least two payments on each, and every kind of payment across them', () => {
    for (const { data } of examples) {
      expect(data.paymentMethods).toHaveLength(3);
      expect(data.payments.length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(examples.flatMap(({ data }) => data.paymentMethods!.map((method) => method.type)))).toEqual(
      new Set(PAYMENT_METHOD_TYPES.map((type) => type.value)),
    );
    expect(new Set(examples.flatMap(({ data }) => data.payments.map((payment) => payment.methodLabel)))).toEqual(
      new Set(PAYMENT_METHOD_OPTIONS.map((option) => option.label)),
    );
  });

  it('never dates a payment before its invoice or after today, whatever day it is', () => {
    for (const today of ['2024-02-29', '2026-01-01', TODAY]) {
      const onDay = getExampleInvoices({ today });
      expect(onDay.map((example) => example.status)).toEqual(examples.map((example) => example.status));
      for (const { data } of onDay) {
        for (const payment of data.payments) {
          expect(payment.paymentDate >= data.issueDate && payment.paymentDate <= today).toBe(true);
        }
      }
    }
  });

  it('prints the flag beside the invoice number, and says "example" nowhere else', () => {
    for (const { data } of examples) {
      const html = renderInvoiceHtml(data);
      expect(html).toMatch(new RegExp(`${data.invoiceNumber}</div>\\s*<div class="invoice-flag">${EXAMPLE_INVOICE_FLAG}</div>`));
      const { invoiceFlag: _flag, logoDataUri: _logo, items, ...rest } = data;
      const text = JSON.stringify({ ...rest, items: items.map(({ id: _id, ...item }) => item) });
      expect(text).not.toMatch(/example/i);
    }
  });

  it('uses the business currency, and only web addresses that can never exist', () => {
    expect(getExampleInvoices({ today: TODAY, currency: 'PKR' }).every(({ data }) => data.currency === 'PKR')).toBe(true);
    const text = JSON.stringify(examples.map(({ data }) => ({ ...data, logoDataUri: null, signature: null })));
    for (const [, host] of text.matchAll(/(?:@|https?:\/\/|www\.)([a-z.]+)/g)) expect(host).toMatch(/\.test$/);
  });
});

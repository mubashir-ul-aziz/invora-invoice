import { resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';

import { invoiceLineFormSchemaForPricingMethod, UNIT_REQUIRED_MESSAGE } from '../validation';

/** The unit picker each pricing method shows is required on every invoice line (validation only). */

function lineValues(overrides: Record<string, string> = {}) {
  return {
    itemName: 'Widget',
    quantity: '2',
    unit: 'pcs',
    weight: '2',
    weightUnit: 'kg',
    length: '2',
    width: '2',
    height: '2',
    lengthUnit: 'm',
    timeUnit: 'hour',
    priceMode: 'unit' as const,
    unitPrice: '10',
    totalPrice: '',
    discountPercent: '',
    taxPercent: '',
    ...overrides,
  };
}

function unitIssues(method: InvoiceTypeId, values: Record<string, string>, customFieldKeys: string[] = []) {
  const config = resolveInvoiceFieldConfig({ invoiceTypeId: method, customFieldKeys: customFieldKeys as never });
  const result = invoiceLineFormSchemaForPricingMethod(method, config).safeParse(lineValues(values));
  return result.success
    ? []
    : result.error.issues.filter((issue) => issue.message === UNIT_REQUIRED_MESSAGE).map((issue) => issue.path.join('.'));
}

describe('required unit on invoice lines', () => {
  const cases: [InvoiceTypeId, string][] = [
    ['general', 'unit'],
    ['quantity', 'unit'],
    ['service', 'unit'],
    ['weight', 'weightUnit'],
    ['length', 'lengthUnit'],
    ['area', 'lengthUnit'],
    ['volume', 'lengthUnit'],
    ['time', 'timeUnit'],
  ];

  it.each(cases)('%s: a missing %s is rejected with "Select a unit."', (method, key) => {
    expect(unitIssues(method, { [key]: '' })).toEqual([key]);
    expect(unitIssues(method, { [key]: '   ' })).toEqual([key]);
  });

  it.each(cases)('%s: a chosen unit passes', (method) => {
    expect(unitIssues(method, {})).toEqual([]);
  });

  it('only the method\'s own unit field is required (others may stay blank)', () => {
    expect(unitIssues('weight', { unit: '', lengthUnit: '', timeUnit: '' })).toEqual([]);
    expect(unitIssues('general', { weightUnit: '', lengthUnit: '', timeUnit: '' })).toEqual([]);
  });

  it('is required in Total Item Price mode and in AREA Enter Total mode too', () => {
    expect(unitIssues('general', { unit: '', priceMode: 'total', unitPrice: '', totalPrice: '50' })).toEqual(['unit']);
    expect(unitIssues('area', { lengthUnit: '', measurementMode: 'total', totalMeasurement: '20' })).toEqual(['lengthUnit']);
  });

  it('Custom requires a unit only when its field set includes Unit', () => {
    expect(unitIssues('custom', { unit: '' }, ['itemName', 'quantity', 'unit', 'unitPrice'])).toEqual(['unit']);
    expect(unitIssues('custom', { unit: '' }, ['itemName', 'quantity', 'unitPrice'])).toEqual([]);
  });
});

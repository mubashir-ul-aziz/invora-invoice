import { formatNextInvoiceNumber, previewNextInvoiceNumber } from '../types';

/** BUG-19 — no malformed "INV--1" preview before the business code exists. */
describe('previewNextInvoiceNumber', () => {
  it('is null (show a placeholder) while there is no business code', () => {
    expect(previewNextInvoiceNumber('INV-', null, 1)).toBeNull();
    expect(previewNextInvoiceNumber('INV-', undefined, 1)).toBeNull();
    expect(previewNextInvoiceNumber('INV-', '', 1)).toBeNull();
    expect(previewNextInvoiceNumber('INV-', '  ', 1)).toBeNull();
  });

  it('matches the real numbering format once the code exists', () => {
    expect(previewNextInvoiceNumber('QA-', 'ABC123', 3)).toBe('QA-ABC123-3');
    expect(previewNextInvoiceNumber('QA-', 'ABC123', 3)).toBe(formatNextInvoiceNumber('QA-', 'ABC123', 3));
  });
});

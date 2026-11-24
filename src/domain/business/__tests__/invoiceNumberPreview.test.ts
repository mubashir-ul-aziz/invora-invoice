import { formatNextInvoiceNumber, previewNextInvoiceNumber } from '../types';

describe('formatNextInvoiceNumber (prefix + 2-digit padded sequence)', () => {
  it('pads to 2 digits: INV-01 … INV-09, INV-10 … INV-99', () => {
    expect(formatNextInvoiceNumber('INV-', 1)).toBe('INV-01');
    expect(formatNextInvoiceNumber('INV-', 9)).toBe('INV-09');
    expect(formatNextInvoiceNumber('INV-', 10)).toBe('INV-10');
    expect(formatNextInvoiceNumber('INV-', 99)).toBe('INV-99');
  });

  it('keeps growing past 99 with no upper limit', () => {
    expect(formatNextInvoiceNumber('INV-', 100)).toBe('INV-100');
    expect(formatNextInvoiceNumber('INV-', 1234)).toBe('INV-1234');
    expect(formatNextInvoiceNumber('INV-', 1_000_000)).toBe('INV-1000000');
  });

  it('never includes the business code', () => {
    expect(formatNextInvoiceNumber('INV-', 3)).not.toMatch(/\d{6}/);
  });

  it('adds a "-" after a prefix that ends in a letter or digit, and keeps an existing separator', () => {
    expect(formatNextInvoiceNumber('INV', 1)).toBe('INV-01');
    expect(formatNextInvoiceNumber('ACM2', 5)).toBe('ACM2-05');
    expect(formatNextInvoiceNumber('QA-', 3)).toBe('QA-03');
    expect(formatNextInvoiceNumber('INV/', 7)).toBe('INV/07');
    expect(formatNextInvoiceNumber(' INV- ', 2)).toBe('INV-02');
  });
});

describe('previewNextInvoiceNumber', () => {
  it('matches the real numbering format, with no placeholder needed', () => {
    expect(previewNextInvoiceNumber('INV-', 1)).toBe('INV-01');
    expect(previewNextInvoiceNumber('QA-', 3)).toBe(formatNextInvoiceNumber('QA-', 3));
  });
});

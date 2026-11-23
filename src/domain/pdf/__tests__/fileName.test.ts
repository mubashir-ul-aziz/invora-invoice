import { invoicePdfFileName } from '../fileName';

describe('invoicePdfFileName', () => {
  it.each([
    ['INV-483920-12', 'INV-483920-12.pdf'],
    ['  QA-973269-2 ', 'QA-973269-2.pdf'],
    ['INV/2026 #5', 'INV-2026-5.pdf'],
    ['Facture é-1', 'Facture-1.pdf'],
    ['../../etc', 'etc.pdf'],
    ['', 'invoice.pdf'],
    [null, 'invoice.pdf'],
    ['///', 'invoice.pdf'],
  ])('%p → %p', (number, expected) => {
    expect(invoicePdfFileName(number)).toBe(expected);
  });
});

import { PDFDocument, PDFPage } from 'pdf-lib';

import { footerPageLabel, stampPageNumbers } from '../stampPageNumbers';

async function blankPdf(pageCount: number): Promise<string> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage([612, 792]);
  }
  return doc.saveAsBase64();
}

/** The right-hand footer label drawn on each page, in page order. */
async function footerLabels(pageCount: number, invoiceNumber?: string | null): Promise<string[]> {
  const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
  try {
    await stampPageNumbers(await blankPdf(pageCount), { invoiceNumber });
    return drawText.mock.calls.map(([text]) => text).filter((text) => /Page \d+ of \d+$/.test(text));
  } finally {
    drawText.mockRestore();
  }
}

describe('page footer: invoice number on every page (P3)', () => {
  it('prints "<invoice number> · Page N of M" on every page', async () => {
    expect(await footerLabels(3, 'INV-0042')).toEqual(['INV-0042 · Page 1 of 3', 'INV-0042 · Page 2 of 3', 'INV-0042 · Page 3 of 3']);
  });

  it('keeps the label right-aligned 30pt from the edge with the invoice number', async () => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(1), { invoiceNumber: 'INV-0042' });
      const [text, options] = drawText.mock.calls.find(([t]) => t.endsWith('Page 1 of 1'))!;
      expect((options?.x ?? 0) + options!.font!.widthOfTextAtSize(text, options!.size!)).toBeCloseTo(612 - 30, 5);
    } finally {
      drawText.mockRestore();
    }
  });

  it.each([undefined, null, '', '   '])('prints only "Page N of M" without an invoice number (%p)', async (invoiceNumber) => {
    expect(await footerLabels(2, invoiceNumber)).toEqual(['Page 1 of 2', 'Page 2 of 2']);
  });

  it('falls back to the page number alone when the standard font cannot draw the invoice number', async () => {
    // Arabic digits/letters are outside the PDF standard font's character set: never fail to stamp the page.
    expect(await footerLabels(2, 'فاتورة-١٢')).toEqual(['Page 1 of 2', 'Page 2 of 2']);
  });

  it('cuts a very long invoice number with "..." so it never reaches "Powered by Metriqo"', async () => {
    const [label] = await footerLabels(1, `INV-${'9'.repeat(120)}`);
    expect(label).toMatch(/^INV-9+\.\.\. · Page 1 of 1$/);
    expect(label.length).toBeLessThan(80);
  });

  it('footerPageLabel', () => {
    expect(footerPageLabel('INV-7', 2, 5)).toBe('INV-7 · Page 2 of 5');
    expect(footerPageLabel(null, 1, 1)).toBe('Page 1 of 1');
  });
});

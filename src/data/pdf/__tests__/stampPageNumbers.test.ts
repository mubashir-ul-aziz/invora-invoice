import { PDFArray, PDFDict, PDFDocument, PDFName, PDFPage, PDFString, StandardFonts } from 'pdf-lib';

import { PDF_FOOTER_RESERVE } from '@/domain/pdf/pageFooter';
import { PDF_PAGE_DIMENSIONS } from '@/domain/pdf/pageSize';

import { generatedOnX, normalizeFooterLinkUrl, stampPageNumbers } from '../stampPageNumbers';

const PLAY_URL = 'https://play.google.com/store/apps/details?id=example.app';

async function blankPdf(pageCount: number, size: [number, number] = [612, 792]): Promise<string> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i += 1) {
    doc.addPage(size);
  }
  return doc.saveAsBase64();
}

interface LinkAnnot {
  subtype: string | undefined;
  rect: number[];
  border: number[];
  actionType: string | undefined;
  uri: string | undefined;
}

function linkAnnots(page: PDFPage): LinkAnnot[] {
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) {
    return [];
  }
  return annots.asArray().map((ref) => {
    const annot = page.doc.context.lookup(ref, PDFDict);
    const action = annot.lookup(PDFName.of('A'), PDFDict);
    const numbers = (name: string) =>
      annot
        .lookup(PDFName.of(name), PDFArray)
        .asArray()
        .map((n) => Number(n.toString()));
    return {
      subtype: annot.get(PDFName.of('Subtype'))?.toString(),
      rect: numbers('Rect'),
      border: numbers('Border'),
      actionType: action.get(PDFName.of('S'))?.toString(),
      uri: action.lookup(PDFName.of('URI'), PDFString).decodeText(),
    };
  });
}

describe('stampPageNumbers', () => {
  it.each([1, 2, 5])('keeps all %i page(s) and page size intact', async (pageCount) => {
    const stamped = await stampPageNumbers(await blankPdf(pageCount), { footerLinkUrl: PLAY_URL });
    const doc = await PDFDocument.load(stamped);
    expect(doc.getPageCount()).toBe(pageCount);
    doc.getPages().forEach((page) => expect(page.getSize()).toEqual({ width: 612, height: 792 }));
  });

  it('writes "Page N of M" right-aligned at the bottom-right of every page', async () => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(3));
      const pageCalls = drawText.mock.calls.filter(([text]) => text.startsWith('Page '));
      expect(pageCalls.map(([text]) => text)).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3']);
      pageCalls.forEach(([, options]) => {
        expect(options?.y).toBe(12);
        // Right edge 30pt in from the page edge, like the body's right margin.
        const right = (options?.x ?? 0) + options!.font!.widthOfTextAtSize(pageCalls[0][0], options!.size!);
        expect(right).toBeCloseTo(612 - 30, 5);
      });
    } finally {
      drawText.mockRestore();
    }
  });

  it.each([1, 2, 7])('writes "Powered by Metriqo" at the bottom-left of all %i page(s)', async (pageCount) => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(pageCount), { footerLinkUrl: PLAY_URL });
      const powered = drawText.mock.calls.filter(([text]) => text === 'Powered by ');
      const brand = drawText.mock.calls.filter(([text]) => text === 'Metriqo');
      expect(powered).toHaveLength(pageCount);
      expect(brand).toHaveLength(pageCount);
      powered.forEach(([, options]) => {
        expect(options).toMatchObject({ x: 30, y: 12, size: 8 });
        // Subtle grey.
        expect(options?.color).toMatchObject({ red: 0x88 / 255, green: 0x88 / 255, blue: 0x88 / 255 });
      });
      brand.forEach(([, options]) => {
        expect(options).toMatchObject({ y: 12, size: 8 });
        // Brand primary #2563EB.
        expect(options?.color).toMatchObject({ red: 0x25 / 255, green: 0x63 / 255, blue: 0xeb / 255 });
        expect(options!.x!).toBeGreaterThan(30);
      });
    } finally {
      drawText.mockRestore();
    }
  });

  it.each([
    ['A4', PDF_PAGE_DIMENSIONS.a4],
    ['US Letter', PDF_PAGE_DIMENSIONS.letter],
  ])('adds one clickable URI link per page over the footer on %s', async (_label, { width, height }) => {
    const stamped = await stampPageNumbers(await blankPdf(3, [width, height]), { footerLinkUrl: PLAY_URL });
    const doc = await PDFDocument.load(stamped);
    doc.getPages().forEach((page) => {
      const links = linkAnnots(page);
      expect(links).toHaveLength(1);
      const [link] = links;
      expect(link).toMatchObject({ subtype: '/Link', actionType: '/URI', uri: PLAY_URL, border: [0, 0, 0] });
      const [x1, y1, x2, y2] = link.rect;
      // Starts at the left margin, covers the whole "Powered by Metriqo" text…
      expect(x1).toBeCloseTo(29, 5);
      expect(x2).toBeGreaterThan(30 + 70);
      // …stays inside the reserved bottom strip (never over invoice content) and on the page…
      expect(y1).toBeGreaterThan(0);
      expect(y2).toBeLessThanOrEqual(PDF_FOOTER_RESERVE);
      // …and ends well before the right-aligned page number.
      expect(x2).toBeLessThan(width / 2);
    });
  });

  it.each([
    ['not set', undefined],
    ['empty', ''],
    ['not a web address', 'market://details?id=x'],
  ])('draws the footer without a link when the URL is %s', async (_label, url) => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      const stamped = await stampPageNumbers(await blankPdf(2), { footerLinkUrl: url });
      expect(drawText.mock.calls.filter(([text]) => text === 'Metriqo')).toHaveLength(2);
      const doc = await PDFDocument.load(stamped);
      doc.getPages().forEach((page) => expect(linkAnnots(page)).toEqual([]));
    } finally {
      drawText.mockRestore();
    }
  });

  it('draws no arrow or other strokes after "Metriqo"', async () => {
    const drawLine = jest.spyOn(PDFPage.prototype, 'drawLine');
    try {
      await stampPageNumbers(await blankPdf(2), { footerLinkUrl: PLAY_URL });
      expect(drawLine).not.toHaveBeenCalled();
    } finally {
      drawLine.mockRestore();
    }
  });
});

describe('stampPageNumbers "Generated on" label', () => {
  const GENERATED = 'Generated on: 22 Dec 2026 | 01:48 AM';

  function textCalls(drawText: jest.SpyInstance) {
    return drawText.mock.calls as [string, { x: number; y: number; size: number; font: { widthOfTextAtSize: (t: string, s: number) => number } }][];
  }

  it.each([
    ['A4', PDF_PAGE_DIMENSIONS.a4],
    ['US Letter', PDF_PAGE_DIMENSIONS.letter],
  ])('prints the same label at the same place on every page on %s, clear of both sides', async (_label, { width, height }) => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(12, [width, height]), {
        footerLinkUrl: PLAY_URL,
        invoiceNumber: 'INV-483920-12',
        generatedOn: GENERATED,
      });
      const calls = textCalls(drawText);
      const generated = calls.filter(([text]) => text === GENERATED);
      expect(generated).toHaveLength(12);
      expect(new Set(generated.map(([, o]) => o.x)).size).toBe(1);
      const [, opts] = generated[0];
      expect(opts.y).toBe(12);
      const left = opts.x;
      const right = left + opts.font.widthOfTextAtSize(GENERATED, opts.size);
      // Clear of "Powered by Metriqo"…
      const brand = calls.find(([text]) => text === 'Metriqo')!;
      expect(left).toBeGreaterThan(brand[1].x + brand[1].font.widthOfTextAtSize('Metriqo', brand[1].size));
      // …and of the widest right-hand label.
      const last = calls.find(([text]) => text === 'INV-483920-12 \u00b7 Page 12 of 12')!;
      expect(right).toBeLessThan(last[1].x);
      // Centred on the page when there's room.
      expect((left + right) / 2).toBeCloseTo(width / 2, 5);
    } finally {
      drawText.mockRestore();
    }
  });

  it('draws all three footer labels at one font size on one baseline, the same distance from the page end', async () => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(2), { invoiceNumber: 'INV-04', generatedOn: GENERATED });
      const calls = textCalls(drawText);
      expect(calls).toHaveLength(8); // "Powered by ", "Metriqo", the generated time and the page label, per page
      calls.forEach(([, opts]) => expect(opts).toMatchObject({ size: 8, y: 12 }));
    } finally {
      drawText.mockRestore();
    }
  });

  it('moves left of a long invoice number rather than overlapping it', async () => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(2), { invoiceNumber: 'X'.repeat(80), generatedOn: GENERATED });
      const calls = textCalls(drawText);
      const [, opts] = calls.find(([text]) => text === GENERATED)!;
      const pageLabel = calls.find(([text]) => text.endsWith('Page 2 of 2'))!;
      expect(opts.x + opts.font.widthOfTextAtSize(GENERATED, opts.size)).toBeLessThan(pageLabel[1].x);
      expect(opts.x).toBeGreaterThan(30 + 70);
    } finally {
      drawText.mockRestore();
    }
  });

  it.each([undefined, null, '   '])('draws no middle label when it is %p', async (generatedOn) => {
    const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
    try {
      await stampPageNumbers(await blankPdf(2), { generatedOn });
      // Two texts for "Powered by Metriqo" plus the page label, per page — nothing else.
      expect(drawText).toHaveBeenCalledTimes(6);
    } finally {
      drawText.mockRestore();
    }
  });

  it('gives no position when the label cannot fit between the two sides', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    expect(generatedOnX(GENERATED, font, { pageCenter: 100, leftEnd: 80, rightStart: 140 })).toBeNull();
  });
});

describe('normalizeFooterLinkUrl', () => {
  it('keeps a trimmed http(s) URL exactly as configured', () => {
    expect(normalizeFooterLinkUrl(`  ${PLAY_URL} `)).toBe(PLAY_URL);
  });

  it.each([undefined, null, '', '   ', 'play.google.com/store', 'javascript:alert(1)'])('rejects %p', (raw) => {
    expect(normalizeFooterLinkUrl(raw)).toBeNull();
  });
});

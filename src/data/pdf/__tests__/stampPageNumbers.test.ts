import { PDFArray, PDFDict, PDFDocument, PDFName, PDFPage, PDFString } from 'pdf-lib';

import { PDF_FOOTER_RESERVE } from '@/domain/pdf/pageFooter';
import { PDF_PAGE_DIMENSIONS } from '@/domain/pdf/pageSize';

import { normalizeFooterLinkUrl, stampPageNumbers } from '../stampPageNumbers';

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

describe('normalizeFooterLinkUrl', () => {
  it('keeps a trimmed http(s) URL exactly as configured', () => {
    expect(normalizeFooterLinkUrl(`  ${PLAY_URL} `)).toBe(PLAY_URL);
  });

  it.each([undefined, null, '', '   ', 'play.google.com/store', 'javascript:alert(1)'])('rejects %p', (raw) => {
    expect(normalizeFooterLinkUrl(raw)).toBeNull();
  });
});

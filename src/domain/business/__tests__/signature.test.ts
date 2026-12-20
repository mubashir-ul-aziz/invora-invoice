import { isDataUri, parseDataUri } from '@/domain/shared/dataUri';

import {
  buildSignatureSvg,
  isSvgImageUri,
  SIGNATURE_INK_COLOR,
  strokeToPathData,
  svgToDataUri,
  svgXmlFromDataUri,
} from '../signature';

describe('strokeToPathData', () => {
  it('is empty for no points and a dot for a single tap', () => {
    expect(strokeToPathData([])).toBe('');
    expect(strokeToPathData([{ x: 10, y: 20 }])).toBe('M10 20l0.1 0');
  });

  it('starts at the first point, curves through the midpoints and ends on the last point', () => {
    const d = strokeToPathData([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 20, y: 0 },
    ]);
    expect(d).toBe('M0 0Q10 10 15 5L20 0');
  });

  it('rounds coordinates to one decimal, so the SVG stays small', () => {
    expect(strokeToPathData([{ x: 1.23456, y: 9.87654 }, { x: 2.5, y: 3 }])).toBe('M1.2 9.9L2.5 3');
  });
});

describe('buildSignatureSvg', () => {
  it('is null when nothing was drawn', () => {
    expect(buildSignatureSvg([])).toBeNull();
    expect(buildSignatureSvg([[]])).toBeNull();
  });

  it('crops the drawing to the ink plus room for the pen width, so no empty pad space reaches the invoice', () => {
    const svg = buildSignatureSvg([
      [
        { x: 100, y: 50 },
        { x: 200, y: 80 },
      ],
      [{ x: 150, y: 60 }],
    ])!;
    // Ink spans x 100–200 and y 50–80; padded by 5 (2 × the 2.5 stroke width) on every side.
    expect(svg).toContain('viewBox="95 45 110 40"');
    expect(svg).toContain('width="110" height="40"');
    expect(svg).toContain(`stroke="${SIGNATURE_INK_COLOR}"`);
    expect(svg).toContain('fill="none"');
    // Both strokes end up in the one path.
    expect(svg).toContain('d="M100 50L200 80M150 60l0.1 0"');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
  });
});

describe('SVG data uris', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>';

  it('round-trips through a plain (percent-encoded) data uri', () => {
    const uri = svgToDataUri(svg);
    expect(uri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(uri).not.toContain('"'); // safe inside an HTML attribute
    expect(svgXmlFromDataUri(uri)).toBe(svg);
  });

  it('also reads a base64 one (how a saved .svg file comes back for the PDF)', () => {
    expect(svgXmlFromDataUri(`data:image/svg+xml;base64,${btoa(svg)}`)).toBe(svg);
  });

  it('is null for anything that is not an SVG data uri', () => {
    expect(svgXmlFromDataUri('data:image/png;base64,AAAA')).toBeNull();
    expect(svgXmlFromDataUri('file:///signature.svg')).toBeNull();
    expect(svgXmlFromDataUri(null)).toBeNull();
  });

  it('tells a drawn signature (data uri or .svg file) from a photo', () => {
    expect(isSvgImageUri(svgToDataUri(svg))).toBe(true);
    expect(isSvgImageUri('file:///data/branding/signature-1.svg')).toBe(true);
    expect(isSvgImageUri('file:///data/branding/signature-1.SVG?x=1')).toBe(true);
    expect(isSvgImageUri('file:///cache/photo.jpg')).toBe(false);
    expect(isSvgImageUri('data:image/png;base64,AAAA')).toBe(false);
    expect(isSvgImageUri(null)).toBe(false);
  });
});

describe('parseDataUri', () => {
  it('reads the type, the encoding and the payload', () => {
    expect(parseDataUri('data:image/png;base64,AAAA')).toEqual({ mimeType: 'image/png', encoding: 'base64', data: 'AAAA' });
    expect(parseDataUri('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E')).toEqual({
      mimeType: 'image/svg+xml',
      encoding: 'utf8',
      data: '<svg/>',
    });
  });

  it('is null for anything else', () => {
    expect(parseDataUri('file:///a.png')).toBeNull();
    expect(parseDataUri('data:nocomma')).toBeNull();
    expect(parseDataUri('data:text/plain,%E0%A4%A')).toBeNull(); // broken percent-encoding
    expect(parseDataUri(null)).toBeNull();
    expect(isDataUri('data:x,y')).toBe(true);
    expect(isDataUri('file:///x')).toBe(false);
  });
});

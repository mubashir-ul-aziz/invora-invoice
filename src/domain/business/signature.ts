import { parseDataUri } from '@/domain/shared/dataUri';

/**
 * The business owner's signature and company stamp, printed at the end of every invoice PDF.
 *
 * A signature is either drawn on screen (finger, stylus or mouse; see `SignaturePad`) or uploaded as a photo. A
 * drawn one is kept as an SVG: it stays sharp at any size and is only a few KB. A stamp is always an uploaded photo
 * (a rubber stamp can't be drawn). Both are stored like the logo: a file in the app's own storage, frozen onto each
 * invoice when it is issued.
 */

export interface SignaturePoint {
  x: number;
  y: number;
}

/** One continuous pen-down-to-pen-up line. */
export type SignatureStroke = SignaturePoint[];

/** Dark blue-black, like a ballpoint pen. */
export const SIGNATURE_INK_COLOR = '#1F2A5A';
export const SIGNATURE_STROKE_WIDTH = 2.5;

/** Longest signatory name / title, so it always fits on one line under the signature. */
export const SIGNATORY_TEXT_MAX_LENGTH = 60;

/** Under the signature line when no signatory title is set. */
export const DEFAULT_SIGNATURE_CAPTION = 'Authorized Signature';

const round = (value: number) => Math.round(value * 10) / 10;

/**
 * SVG path data for one stroke, smoothed with quadratic curves through the midpoints of its points, so the line
 * looks like ink rather than a chain of straight segments. A single tap becomes a dot.
 */
export function strokeToPathData(stroke: SignatureStroke): string {
  if (stroke.length === 0) return '';
  const [first] = stroke;
  if (stroke.length === 1) {
    return `M${round(first.x)} ${round(first.y)}l0.1 0`;
  }
  let d = `M${round(first.x)} ${round(first.y)}`;
  for (let i = 1; i < stroke.length - 1; i += 1) {
    const point = stroke[i];
    const next = stroke[i + 1];
    d += `Q${round(point.x)} ${round(point.y)} ${round((point.x + next.x) / 2)} ${round((point.y + next.y) / 2)}`;
  }
  const last = stroke[stroke.length - 1];
  d += `L${round(last.x)} ${round(last.y)}`;
  return d;
}

/**
 * A standalone SVG document of the strokes, cropped to the ink (plus room for the pen width), so the empty part of
 * the drawing pad never becomes white space on the invoice. Null when nothing was drawn.
 */
export function buildSignatureSvg(strokes: SignatureStroke[]): string | null {
  const points = strokes.flat();
  if (points.length === 0) return null;
  const pad = SIGNATURE_STROKE_WIDTH * 2;
  const minX = Math.min(...points.map((p) => p.x)) - pad;
  const minY = Math.min(...points.map((p) => p.y)) - pad;
  const width = Math.max(1, Math.max(...points.map((p) => p.x)) + pad - minX);
  const height = Math.max(1, Math.max(...points.map((p) => p.y)) + pad - minY);
  const d = strokes.map(strokeToPathData).filter(Boolean).join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${round(minX)} ${round(minY)} ${round(width)} ${round(height)}" ` +
    `width="${round(width)}" height="${round(height)}">` +
    `<path d="${d}" fill="none" stroke="${SIGNATURE_INK_COLOR}" stroke-width="${SIGNATURE_STROKE_WIDTH}" ` +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>'
  );
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** True for a drawn (SVG) signature, whether still a `data:` URI or already saved as a `.svg` file. */
export function isSvgImageUri(uri: string | null | undefined): boolean {
  if (!uri) return false;
  if (uri.startsWith('data:')) return parseDataUri(uri)?.mimeType === 'image/svg+xml';
  return uri.toLowerCase().split('?')[0].endsWith('.svg');
}

/** The SVG markup inside an `image/svg+xml` data URI (plain or base64), or null for anything else. */
export function svgXmlFromDataUri(uri: string | null | undefined): string | null {
  const parsed = parseDataUri(uri);
  if (!parsed || parsed.mimeType !== 'image/svg+xml') return null;
  if (parsed.encoding === 'utf8') return parsed.data;
  try {
    return atob(parsed.data);
  } catch {
    return null;
  }
}

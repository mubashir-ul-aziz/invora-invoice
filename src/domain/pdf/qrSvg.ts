import QRCode from 'qrcode';

/** Light cells around the code, in modules: the minimum scanners expect. */
const QUIET_ZONE = 2;

/**
 * An inline SVG QR code for `text` (a payment link), drawn as one path of dark cells, so it prints sharp at any
 * size and needs no image file or network. Null when the text can't be encoded (too long for a QR code), so the
 * PDF still prints the link itself. Pure and synchronous: the same `qrcode` encoder the business card's QR uses.
 */
export function qrCodeSvg(text: string, sizePx: number): string | null {
  let modules: { size: number; data: ArrayLike<number | boolean> };
  try {
    modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules;
  } catch {
    return null;
  }
  const { size, data } = modules;
  const box = size + QUIET_ZONE * 2;
  let path = '';
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (data[row * size + col]) {
        path += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${box} ${box}" shape-rendering="crispEdges"><rect width="${box}" height="${box}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

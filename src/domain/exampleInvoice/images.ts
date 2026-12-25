import { buildSignatureSvg, svgToDataUri } from '@/domain/business/signature';

/** A small made-up logo (96 x 96 PNG): React Native's Image, which draws the logo, can't show an SVG. */
const LOGO_PNG_BASE64 = [
  'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAYAAADimHc4AAABy0lEQVR42u3d0Y2CQBQF0GlgEkugBEqhklcDHVCCJViCJVCCJVjCbkwmGz/WVV',
  'hk2OWQ3AK8R584JL6UZl45os0RfY445YgxR3zsLGN57bcO2rTGlSOaHDHkiMsOC3+WS+mmeUfxhxxxVPLLuXV1WKr8LkdclTo5t86635bvXb/A',
  'p2HuyDkrb7GcJ40k5b8HwdjZ+jgqX7iKem+6n+a+u5117o4ORs+WRlH5hauYddPcAwwKWT3DPYCznQpnR/enmgqpkzaV41Rl1Emfypm2MurklH',
  'b6MGUzD3WSEuoGAAAAigAAQAAAkP8I8NcvAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFgvWy0PAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAACAIioD+PPuehn9fX3dnCxwqJveCpO6aS3xqZeLNVZ1M1jkVjeNVYb1crTMs16uD5c7W2e7Sj',
  'oLnbc0eqw0Xy3nKTvlDxCWLf/h3DeONjJ2nuyZd3c0726nS0tcZST5NEx4188aOS9ANOXYwtnRN2c7pZsmrXGVU9S+PE/Y40Odsbz2/utUc8b1',
  'CSk4lmI3uk+vAAAAAElFTkSuQmCC',
].join('');

export const EXAMPLE_LOGO_DATA_URI = `data:image/png;base64,${LOGO_PNG_BASE64}`;

/** A made-up scribble, built the same way as a signature drawn in the app. */
export const EXAMPLE_SIGNATURE_DATA_URI = svgToDataUri(
  buildSignatureSvg([
    [
      { x: 10, y: 48 }, { x: 22, y: 20 }, { x: 34, y: 8 }, { x: 36, y: 26 }, { x: 28, y: 54 }, { x: 40, y: 38 },
      { x: 52, y: 32 }, { x: 54, y: 46 }, { x: 66, y: 34 }, { x: 74, y: 46 }, { x: 86, y: 32 }, { x: 96, y: 46 },
      { x: 112, y: 36 }, { x: 140, y: 40 },
    ],
    [{ x: 18, y: 62 }, { x: 70, y: 57 }, { x: 128, y: 58 }],
  ]) ?? '',
);

/** A round company stamp. */
export const EXAMPLE_STAMP_DATA_URI = svgToDataUri(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100">' +
    '<circle cx="50" cy="50" r="46" fill="none" stroke="#1F5FA8" stroke-width="3"/>' +
    '<circle cx="50" cy="50" r="38" fill="none" stroke="#1F5FA8" stroke-width="1.5"/>' +
    '<path d="M30 40H70M30 60H70" stroke="#1F5FA8" stroke-width="1.5"/>' +
    '<text x="50" y="54" font-family="Arial" font-size="11" font-weight="bold" fill="#1F5FA8" text-anchor="middle">TRADING</text></svg>',
);

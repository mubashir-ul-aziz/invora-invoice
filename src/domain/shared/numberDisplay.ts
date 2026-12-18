import { decimalFromNumber, decimalToText } from './exactDecimal';

/**
 * The app's one display rule for numbers (TC-INV-024): at most 2 decimal places, and any further digits are cut
 * off, never rounded (7.875 → "7.87", 10.999 → "10.99"). Display only: lines are still priced, and values still
 * stored, at full precision.
 */
export const DISPLAY_DECIMALS = 2;

/** A quantity, measurement or percentage for display: "7.87", "2.5" (no trailing zeros), "60,000". */
export function formatMeasure(value: number): string {
  return Number.isFinite(value) ? formatTruncated(value, 0) : String(value);
}

/**
 * `value` cut to `DISPLAY_DECIMALS` places, with at least `minDecimals` of them shown and thousands separators.
 * Negatives get a leading "-", except when nothing is left to show (-0.001 → "0.00", never "-0.00").
 */
export function formatTruncated(value: number, minDecimals: number): string {
  const [whole, fraction] = truncateToFixed(value, minDecimals).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/**
 * Like `toFixed(2)` but truncating, with no thousands separators: 7.899 → "7.89". Works on the number's decimal
 * text, because `Math.trunc(x * 100) / 100` would turn 1.15 into 1.14 (1.15 × 100 is 114.99999999999999).
 */
export function truncateToFixed(value: number, minDecimals: number = DISPLAY_DECIMALS): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  // 15 significant digits is what a double reliably holds. Dropping the rest removes binary noise first, so
  // 4.35 × 100 = 434.99999999999994 shows as 435 rather than 434.99.
  const clean = Number(value.toPrecision(15));
  const [whole, fraction = ''] = decimalToText(decimalFromNumber(clean), DISPLAY_DECIMALS).split('.');
  const digits = fraction.padEnd(minDecimals, '0');
  return digits ? `${whole}.${digits}` : whole;
}

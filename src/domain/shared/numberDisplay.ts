import { decimalFromNumber, decimalToText, type Decimal } from './exactDecimal';

/**
 * The app's one display rule for numbers (TC-INV-024): at most 2 decimal places, and any further digits are cut
 * off, never rounded (7.875 → "7.87", 10.999 → "10.99"). Display only: lines are still priced, and values still
 * stored, at full precision.
 *
 * The one exception is an AREA/VOLUME measurement result (`formatExactMeasure`): it is shown exactly, so the
 * invoice's "7.875 m² × $10 = $78.75" can be checked by hand.
 */
export const DISPLAY_DECIMALS = 2;

/**
 * The most decimals an exact AREA/VOLUME result can have: every input has at most 2, and a volume multiplies three
 * of them (2 + 2 + 2). An area has at most 4.
 */
export const EXACT_MEASURE_DECIMALS = 6;

/** A quantity, measurement or percentage for display: "7.87", "2.5" (no trailing zeros), "60,000". */
export function formatMeasure(value: number): string {
  return Number.isFinite(value) ? formatTruncated(value, 0) : String(value);
}

/**
 * An AREA/VOLUME measurement for display, exactly as it is priced: "7.875", "1.953125", "20", "1,234.5625".
 * No trailing zeros; nothing is rounded. Values with more than `EXACT_MEASURE_DECIMALS` decimals (which 2-decimal
 * inputs can't produce) are cut there.
 */
export function formatExactMeasure(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  // Drops binary noise first (1.1 × 1.1 = 1.2100000000000002 → 1.21), as `truncateToFixed` does.
  return formatExactDecimal(decimalFromNumber(Number(value.toPrecision(15))));
}

/**
 * A stored price for display exactly as it is priced, never cut: "10.00", "1.1234", "1,000.5" → "1,000.50". At
 * least 2 decimals (like every other amount); more only when the stored value has them — prices saved before
 * M-09 may have up to 4. Every price typed since has at most 2, so it reads exactly like `formatTruncated`.
 */
export function formatExactAmount(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  const [whole, fraction = ''] = decimalToText(decimalFromNumber(Number(value.toPrecision(15)))).split('.');
  return groupThousands(`${whole}.${fraction.padEnd(DISPLAY_DECIMALS, '0')}`);
}

/** An exact decimal (e.g. a product of dimensions) for display, like `formatExactMeasure`. */
export function formatExactDecimal(value: Decimal): string {
  return groupThousands(decimalToText(value, EXACT_MEASURE_DECIMALS));
}

/**
 * `value` cut to `DISPLAY_DECIMALS` places, with at least `minDecimals` of them shown and thousands separators.
 * Negatives get a leading "-", except when nothing is left to show (-0.001 → "0.00", never "-0.00").
 */
export function formatTruncated(value: number, minDecimals: number): string {
  return groupThousands(truncateToFixed(value, minDecimals));
}

/** "1234567.5" → "1,234,567.5": separators in the whole part only. */
function groupThousands(text: string): string {
  const [whole, fraction] = text.split('.');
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

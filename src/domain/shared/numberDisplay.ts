import { MEASURE_DISPLAY_DECIMALS } from './numericLimits';

/**
 * Display-only formatting for invoice quantities and measurements (QA BUG-03).
 *
 * Lines are priced from the full-precision value, so the number printed beside
 * the price must carry that same precision. Rounding it to 2 decimals made a
 * correct invoice look wrong: "10.5 ft × 8.25 ft = 86.63 ft² × $3.99 = $345.63",
 * when 86.63 × 3.99 = $345.65 (the priced 86.625 ft² gives $345.63).
 *
 * Shows up to `MEASURE_DISPLAY_DECIMALS` (6) places, the most any saved measurement
 * can have, without trailing zeros ("2.5", not "2.50"), and with
 * thousands separators like money ("60,000"). It never changes a stored or
 * priced value. A calculated area/volume can have more than 6 decimals; it is
 * shown rounded to 6, which can only matter for unit prices above
 * ~10,000 per unit.
 */
export function formatMeasure(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  return formatTrimmed(value, MEASURE_DISPLAY_DECIMALS, 0);
}

/**
 * `amount` with at least `minDecimals` and at most `maxDecimals` places (extra trailing zeros
 * trimmed) and thousands separators; negatives get a leading "-". Shared by
 * `formatMeasure` and the unit-price formatter in `domain/business/currency.ts`.
 */
export function formatTrimmed(amount: number, maxDecimals: number, minDecimals: number): string {
  const fixed = Math.abs(amount).toFixed(maxDecimals);
  const [whole, fraction = ''] = fixed.split('.');
  let digits = fraction.replace(/0+$/, '');
  if (digits.length < minDecimals) {
    digits = digits.padEnd(minDecimals, '0');
  }
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const isZero = /^0*$/.test(whole) && /^0*$/.test(fraction);
  return `${amount < 0 && !isZero ? '-' : ''}${grouped}${digits ? `.${digits}` : ''}`;
}

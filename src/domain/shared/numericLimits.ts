/**
 * The app's defined numeric limits (BUG-06) — the single source every form
 * schema, calculated-total check and store guard uses, so a value is either
 * accepted exactly as typed or rejected with a clear message. Nothing is ever
 * clamped, truncated or silently rounded to fit.
 *
 * Why these numbers: amounts are stored as IEEE-754 doubles and rounded to
 * the cent with `Math.round(x * 100) / 100`, which is exact while
 * `x * 100 < 2^53` (≈ 9 × 10^13). Every limit below keeps inputs to at most
 * 14 significant digits and every calculated money value under 10^10, so
 * there's no precision loss, no `Infinity`/`NaN`, and nothing reaches the
 * 10^21 point where `toFixed` switches to exponent notation ("1e+21").
 *
 * - **Money** (payments; calculated line and invoice totals): up to
 *   9,999,999,999.99, 2 decimal places — the app's money is cent-based.
 * - **Price** (unit price, total item price, catalog default price): same
 *   maximum, up to 4 decimal places so legitimate sub-cent unit prices
 *   (e.g. 12.345 per metre, already supported) keep working.
 * - **Measure** (quantity, duration, weight, length, width, height): up to
 *   99,999,999, 6 decimal places.
 * - **Calculated quantity** (length × width [× height] for area/volume):
 *   up to 999,999,999,999.
 */

export interface DecimalLimit {
  max: number;
  /** Most digits allowed after the decimal point. */
  decimals: number;
}

export const MONEY_LIMIT: DecimalLimit = { max: 9_999_999_999.99, decimals: 2 };
export const PRICE_LIMIT: DecimalLimit = { max: 9_999_999_999.99, decimals: 4 };
export const MEASURE_LIMIT: DecimalLimit = { max: 99_999_999, decimals: 6 };
export const MAX_CALCULATED_QUANTITY = 999_999_999_999;
/**
 * A directly-entered AREA/VOLUME total ("Enter Total" measurement mode): the
 * same ceiling a calculated area/volume may reach (`MAX_CALCULATED_QUANTITY`)
 * — so any value Calculate mode can produce can also be entered — with the
 * measure precision every other measurement uses.
 */
export const TOTAL_MEASURE_LIMIT: DecimalLimit = { max: MAX_CALCULATED_QUANTITY, decimals: MEASURE_LIMIT.decimals };

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

/** Whether `text` is well-formed decimal text within `limit` — the same rule the form schemas apply, for code that must decide whether a value is usable without raising a field error. */
export function isValidDecimalText(text: string | null | undefined, limit: DecimalLimit): boolean {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  return DECIMAL_PATTERN.test(trimmed) && decimalLimitMessage(trimmed, limit, 'Value') === null;
}

/**
 * Rounds a calculated measurement to the precision a measurement may be
 * entered with (`MEASURE_LIMIT.decimals`) — used to prefill the "Enter Total"
 * field from a calculated area/volume, so the prefilled text always passes
 * that field's own validation (e.g. 1.234567 × 2.5 = 3.0864175 → "3.086418").
 */
export function roundMeasure(value: number): number {
  const factor = 10 ** MEASURE_LIMIT.decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/** `9999999999.99` → `"9,999,999,999.99"`; `99999999` → `"99,999,999"` — for messages only. */
export function formatLimit(value: number): string {
  const [whole, fraction] = String(value).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/**
 * Checks already well-formed decimal text (`^\d+(\.\d+)?$`) against a limit.
 * Returns a user-facing message, or `null` when within it. Malformed text
 * returns `null` too — reporting that stays with each field's existing
 * "Enter a valid …" rule.
 */
export function decimalLimitMessage(text: string, limit: DecimalLimit, label: string): string | null {
  const trimmed = text.trim();
  if (!DECIMAL_PATTERN.test(trimmed)) {
    return null;
  }
  const fraction = trimmed.split('.')[1] ?? '';
  if (fraction.length > limit.decimals) {
    return limit.decimals === 0
      ? `${label} must be a whole number.`
      : `${label} can have at most ${limit.decimals} decimal place${limit.decimals === 1 ? '' : 's'}.`;
  }
  if (Number(trimmed) > limit.max) {
    return `${label} can't be more than ${formatLimit(limit.max)}.`;
  }
  return null;
}

/** Whether a calculated money value (line or invoice total) is a finite, non-negative amount within `MONEY_LIMIT`. */
export function isMoneyWithinLimit(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= MONEY_LIMIT.max;
}

export const INVOICE_TOTAL_LIMIT_MESSAGE = `This invoice's total can't be more than ${formatLimit(MONEY_LIMIT.max)}. Reduce the amounts or split the work across invoices.`;

/** Thrown by the invoice store when a save would exceed `MONEY_LIMIT` — before anything is persisted or an invoice number reserved. */
export class NumericLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NumericLimitError';
  }
}

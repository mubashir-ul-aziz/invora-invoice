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
 * Every number the user types allows at most 2 decimal places (M-09), and a
 * single comma is read as the decimal mark ("12,50" → 12.50).
 *
 * - **Money** (payments; calculated line and invoice totals): up to
 *   9,999,999,999.99, 2 decimal places — the app's money is cent-based.
 * - **Price** (unit price, total item price, catalog default price): same
 *   maximum, 2 decimal places. Older saved prices with up to 4 places still
 *   load and display (`PRICE_DISPLAY_DECIMALS`).
 * - **Measure** (quantity, duration, weight, length, width, height): up to
 *   99,999,999, 2 decimal places (saved values display up to
 *   `MEASURE_DISPLAY_DECIMALS`).
 * - **Calculated quantity** (length × width [× height] for area/volume):
 *   up to 999,999,999,999.
 */

export interface DecimalLimit {
  max: number;
  /** Most digits allowed after the decimal point. */
  decimals: number;
}

export const MONEY_LIMIT: DecimalLimit = { max: 9_999_999_999.99, decimals: 2 };
/** Most decimal places any typed number may have (M-09). */
export const INPUT_DECIMALS = 2;
export const DECIMAL_PLACES_MESSAGE = 'Use at most 2 decimal places';
export const THOUSANDS_SEPARATOR_MESSAGE = "Don't use thousands separators — enter 1000, not 1,000.";

export const PRICE_LIMIT: DecimalLimit = { max: 9_999_999_999.99, decimals: INPUT_DECIMALS };
export const MEASURE_LIMIT: DecimalLimit = { max: 99_999_999, decimals: INPUT_DECIMALS };
/** A percentage (tax rate, discount): 0–100, 2 decimal places. */
export const PERCENT_LIMIT: DecimalLimit = { max: 100, decimals: INPUT_DECIMALS };
/** Display only — prices saved before M-09 may have up to 4 decimal places and must still show in full. */
export const PRICE_DISPLAY_DECIMALS = 4;
/** Display only — measurements saved before M-09 may have up to 6 decimal places and must still show in full. */
export const MEASURE_DISPLAY_DECIMALS = 6;
export const MAX_CALCULATED_QUANTITY = 999_999_999_999;
/**
 * A directly-entered AREA/VOLUME total ("Enter Total" measurement mode): the
 * same ceiling a calculated area/volume may reach (`MAX_CALCULATED_QUANTITY`)
 * — so any value Calculate mode can produce can also be entered — with the
 * measure precision every other measurement uses.
 */
export const TOTAL_MEASURE_LIMIT: DecimalLimit = { max: MAX_CALCULATED_QUANTITY, decimals: MEASURE_LIMIT.decimals };

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;
const THOUSANDS_PATTERN = /^-?\d{1,3}(,\d{3})+(\.\d*)?$/;
const COMMA_DECIMAL_PATTERN = /^-?\d*,\d+$/;

/** Whether `text` uses commas as thousands separators ("1,000", "12,345,678") — rejected with a clear message, never guessed at. */
export function usesThousandsSeparator(text: string): boolean {
  return THOUSANDS_PATTERN.test(text.trim());
}

/**
 * Trims `text` and reads a single comma as the decimal mark (M-09): "12,50" → "12.50", ",5" → ".5".
 * Thousands separators ("1,000") and anything else come back trimmed but otherwise unchanged, so the
 * schema reports them instead of the value silently changing meaning.
 */
export function normalizeDecimalText(text: string): string {
  const trimmed = text.trim();
  return COMMA_DECIMAL_PATTERN.test(trimmed) && !usesThousandsSeparator(trimmed) ? trimmed.replace(',', '.') : trimmed;
}

/** Normalized decimal text → number, or null when blank/malformed — for live previews of not-yet-validated input. */
export function parseDecimalText(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const normalized = normalizeDecimalText(text);
  return DECIMAL_PATTERN.test(normalized) ? Number(normalized) : null;
}

/**
 * "Enter a valid …" detail for malformed decimal text: a thousands separator gets its own message (M-09),
 * anything else gets `fallback`. Returns null for well-formed (normalized) text.
 */
export function malformedDecimalMessage(text: string, fallback: string): string | null {
  if (DECIMAL_PATTERN.test(normalizeDecimalText(text))) return null;
  return usesThousandsSeparator(text) ? THOUSANDS_SEPARATOR_MESSAGE : fallback;
}

/**
 * The one problem (if any) with percentage text (tax rate, discount): a thousands separator, anything
 * malformed or above 100 (`rangeMessage`), or more than 2 decimal places (M-09). Null when valid.
 */
export function percentTextMessage(text: string, rangeMessage: string): string | null {
  const normalized = normalizeDecimalText(text);
  if (usesThousandsSeparator(normalized)) return THOUSANDS_SEPARATOR_MESSAGE;
  if (!DECIMAL_PATTERN.test(normalized) || Number(normalized) > PERCENT_LIMIT.max) return rangeMessage;
  return decimalLimitMessage(normalized, PERCENT_LIMIT, 'Percentage');
}

/**
 * Keystroke filter for decimal inputs (M-09): typing a third decimal digit is ignored, so the field keeps
 * the previous text. Only a single-character addition is filtered — a paste goes through unchanged and the
 * schema explains what's wrong, rather than the value being silently cut.
 */
export function acceptDecimalKeystroke(previous: string, next: string): string {
  if (next.length !== previous.length + 1) return next;
  const match = /[.,](\d*)$/.exec(next);
  if (match && match[1].length > INPUT_DECIMALS && !usesThousandsSeparator(next)) {
    return previous;
  }
  return next;
}

/** Whether `text` is well-formed decimal text within `limit` — the same rule the form schemas apply, for code that must decide whether a value is usable without raising a field error. */
export function isValidDecimalText(text: string | null | undefined, limit: DecimalLimit): boolean {
  if (typeof text !== 'string') return false;
  const normalized = normalizeDecimalText(text);
  return DECIMAL_PATTERN.test(normalized) && decimalLimitMessage(normalized, limit, 'Value') === null;
}

/**
 * Rounds a calculated measurement to the precision a measurement may be
 * entered with (`MEASURE_LIMIT.decimals`) — used to prefill the "Enter Total"
 * field from a calculated area/volume, so the prefilled text always passes
 * that field's own validation (e.g. 1.25 × 2.5 = 3.125 → "3.13").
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
  const trimmed = normalizeDecimalText(text);
  if (!DECIMAL_PATTERN.test(trimmed)) {
    return null;
  }
  const fraction = trimmed.split('.')[1] ?? '';
  if (fraction.length > limit.decimals) {
    if (limit.decimals === 0) return `${label} must be a whole number.`;
    return limit.decimals === INPUT_DECIMALS
      ? DECIMAL_PLACES_MESSAGE
      : `Use at most ${limit.decimals} decimal place${limit.decimals === 1 ? '' : 's'}`;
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

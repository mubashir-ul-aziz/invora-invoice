/**
 * Exact decimal arithmetic for pricing invoice lines (Step 6 calculation audit).
 *
 * Every amount the user types is decimal text ("333.335", "8.25"). Multiplying
 * the binary doubles and rounding the result is not exact: 3 × 333.335 is
 * exactly 1000.005, but the double product is 1000.0049999999999, which the
 * previous `Math.round((value + Number.EPSILON) * 100) / 100` rounded down to
 * 1000.00 instead of up to 1000.01. Against exact arithmetic, about 0.3% of
 * realistic lines had a subtotal, discount or tax one cent off. Rounding a
 * "cleaned" double (`toPrecision(15)`) fixes small values but double-rounds
 * large ones, so the products themselves are computed exactly instead.
 *
 * A double's shortest round-trip text (`String(n)`) is exactly the decimal it
 * was parsed from, for anything with up to 15 significant digits: every value
 * the app's input limits allow (`numericLimits.ts`). So each input is turned
 * back into its exact decimal, multiplied with BigInt, and rounded half-up
 * (half away from zero) on the exact result, as on paper.
 */

export interface Decimal {
  /** The value is `units / 10^scale`. */
  units: bigint;
  scale: number;
}

const ONE: Decimal = { units: 1n, scale: 0 };

/** The exact decimal a finite number was written as: `0.1` → 1/10, `1e-7` → 1/10^7. Throws on NaN/Infinity. */
export function decimalFromNumber(value: number): Decimal {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Cannot price a non-finite amount (${value}).`);
  }
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(text);
  if (!match) {
    throw new RangeError(`Unexpected number format: ${text}`);
  }
  const [, sign, whole, fraction = '', exponentText] = match;
  let units = BigInt(whole + fraction);
  let scale = fraction.length - Number(exponentText ?? 0);
  if (scale < 0) {
    units *= 10n ** BigInt(-scale);
    scale = 0;
  }
  return { units: sign ? -units : units, scale };
}

export function multiplyDecimals(values: Decimal[]): Decimal {
  return values.reduce((product, value) => ({ units: product.units * value.units, scale: product.scale + value.scale }), ONE);
}

/**
 * An exact decimal as plain text: no exponent, no trailing zeros (7875/10^3 → "7.875", 1440/10 → "144").
 * With `maxDecimals`, further digits are cut off, never rounded (7.875 → "7.87").
 */
export function decimalToText(value: Decimal, maxDecimals = value.scale): string {
  const negative = value.units < 0n;
  const digits = String(negative ? -value.units : value.units).padStart(value.scale + 1, '0');
  const whole = digits.slice(0, digits.length - value.scale);
  const fraction = digits
    .slice(digits.length - value.scale)
    .slice(0, maxDecimals)
    .replace(/0+$/, '');
  const text = fraction ? `${whole}.${fraction}` : whole;
  return negative && text !== '0' ? `-${text}` : text;
}

/** Rounds an exact decimal to whole cents, half-up (half away from zero for a negative value). */
export function decimalToCents(value: Decimal): bigint {
  // cents = units × 100 / 10^scale
  const numerator = value.units * 100n;
  const denominator = 10n ** BigInt(value.scale);
  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  const rounded = (magnitude * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** The exact product of `values`, rounded half-up to cents. */
export function productInCents(values: number[]): bigint {
  return decimalToCents(multiplyDecimals(values.map(decimalFromNumber)));
}

/** `cents × percent / 100`, exact, rounded half-up to cents: a discount or tax amount. */
export function percentOfCents(cents: bigint, percent: number): bigint {
  const pct = decimalFromNumber(percent);
  // cents × pct / 100, expressed as a decimal amount (units/10^scale) in *dollars*: cents/100 × pct/100.
  return decimalToCents({ units: cents * pct.units, scale: pct.scale + 4 });
}

/** A cent count as the amount it represents (the double nearest to it, e.g. 100001n → 1000.01). */
export function centsToAmount(cents: bigint): number {
  return Number(cents) / 100;
}

/** An amount that is already a whole number of cents (a stored line value) as an exact cent count. */
export function amountToCents(amount: number): bigint {
  return BigInt(Math.round(amount * 100));
}

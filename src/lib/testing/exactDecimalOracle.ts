/**
 * Independent reference implementation of the invoice line formula, for tests
 * only. It shares no code with `domain/invoice/calculations.ts`: every value is
 * an exact decimal (BigInt numerator over a power of ten), and rounding is
 * half-up on the exact value, as on paper.
 *
 * Formula (QA_INVOICE_TEST_EVIDENCE/TEST_CASES.md):
 *   subtotal = round(billable quantity × unit price), or round(total item price)
 *   discount = round(subtotal × discount% / 100)
 *   tax      = round((subtotal − discount) × tax% / 100)
 *   total    = subtotal − discount + tax
 */

interface Dec {
  n: bigint;
  /** Number of decimal places: the value is n / 10^scale. */
  scale: number;
}

/** Parses plain decimal text ("12", "0.0005"); test inputs are always written as text so they are exact. */
export function dec(text: string): Dec {
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new Error(`oracle: not a plain decimal: ${text}`);
  }
  const [whole, fraction = ''] = text.split('.');
  return { n: BigInt(whole + fraction), scale: fraction.length };
}

function mul(a: Dec, b: Dec): Dec {
  return { n: a.n * b.n, scale: a.scale + b.scale };
}

const pow10 = (k: number) => 10n ** BigInt(k);

/** Half-up integer division for non-negative values. */
function roundDiv(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}

/** An exact decimal rounded half-up to whole cents. */
function toCents(value: Dec): bigint {
  return roundDiv(value.n * 100n, pow10(value.scale));
}

export interface OracleLine {
  /** Billable quantity factors, multiplied together exactly: [quantity], [weight], [length, width], [l, w, h]… */
  factors: string[];
  unitPrice?: string;
  /** Set for a Total Item Price line: the subtotal, never multiplied by the quantity. */
  totalPrice?: string;
  discountPercent?: string | null;
  taxPercent?: string | null;
}

export interface OracleResult {
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
  /** The same four values in integer cents, for exact summing. */
  cents: { subtotal: bigint; discount: bigint; tax: bigint; total: bigint };
}

export function oracleLine(line: OracleLine): OracleResult {
  let subtotal: bigint;
  if (line.totalPrice != null) {
    subtotal = toCents(dec(line.totalPrice));
  } else {
    const quantity = line.factors.map(dec).reduce(mul, { n: 1n, scale: 0 });
    subtotal = toCents(mul(quantity, dec(line.unitPrice ?? '0')));
  }
  let discount = 0n;
  if (line.discountPercent) {
    const pct = dec(line.discountPercent);
    discount = roundDiv(subtotal * pct.n, 100n * pow10(pct.scale));
  }
  let tax = 0n;
  if (line.taxPercent) {
    const pct = dec(line.taxPercent);
    tax = roundDiv((subtotal - discount) * pct.n, 100n * pow10(pct.scale));
  }
  const total = subtotal - discount + tax;
  const asNumber = (cents: bigint) => Number(cents) / 100;
  return {
    subtotal: asNumber(subtotal),
    discountAmount: asNumber(discount),
    taxAmount: asNumber(tax),
    lineTotal: asNumber(total),
    cents: { subtotal, discount, tax, total },
  };
}

/** Exact invoice totals: the sum of each line's rounded cents. */
export function oracleInvoiceTotals(lines: OracleResult[]) {
  const sum = (pick: (line: OracleResult) => bigint) => Number(lines.reduce((total, line) => total + pick(line), 0n)) / 100;
  return {
    subtotal: sum((line) => line.cents.subtotal),
    discountTotal: sum((line) => line.cents.discount),
    taxTotal: sum((line) => line.cents.tax),
    grandTotal: sum((line) => line.cents.total),
  };
}

/** Deterministic PRNG (mulberry32), so a fuzz failure always reproduces. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random plain decimal text: integer part below `maxWhole`, up to `maxDecimals` places, never zero. */
export function randomDecimalText(random: () => number, maxWhole: number, maxDecimals: number): string {
  const whole = Math.floor(random() * maxWhole);
  const places = Math.floor(random() * (maxDecimals + 1));
  let fraction = '';
  for (let i = 0; i < places; i += 1) {
    fraction += Math.floor(random() * 10);
  }
  if (!places || /^0*$/.test(fraction)) {
    return String(Math.max(whole, 1));
  }
  return `${whole}.${fraction}`;
}

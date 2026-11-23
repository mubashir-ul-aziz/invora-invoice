import { calculateInvoiceTotals, calculateLineTotal, sumInvoiceTotals, toLineCalcInput } from '@/domain/invoice/calculations';
import { EMPTY_INVOICE_ITEM_INPUT, type InvoiceItemInput } from '@/domain/invoice/types';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { editablePaymentCap, overpaidAmount, remainingBalance, summarizeInvoicePayments } from '@/domain/payment/calculations';
import { oracleInvoiceTotals, oracleLine, randomDecimalText, seededRandom, type OracleLine } from '@/lib/testing/exactDecimalOracle';

/**
 * Invoice calculation regression suite (Step 6 of the mobile QA plan).
 *
 * Expected values are never produced by the app's own functions: they are
 * QA's independently computed figures (QA_INVOICE_TEST_EVIDENCE), hand-worked
 * literals, or the exact-decimal oracle in `lib/testing/exactDecimalOracle.ts`.
 */

const line = (overrides: Partial<InvoiceItemInput>): InvoiceItemInput => ({
  ...EMPTY_INVOICE_ITEM_INPUT,
  itemName: 'Line',
  quantity: null,
  ...overrides,
});

const priced = (method: InvoiceTypeId, item: InvoiceItemInput) => calculateLineTotal(toLineCalcInput(item), method);

describe('all 9 pricing methods: QA line cases (TEST_CASES.md §A, literal expected totals)', () => {
  it.each<[string, InvoiceTypeId, Partial<InvoiceItemInput>, number]>([
    ['M-GEN-01 5 × $20', 'general', { quantity: 5, unitPrice: 20 }, 100],
    ['M-GEN-02 total item price $250', 'general', { quantity: 5, priceMode: 'total', totalPrice: 250 }, 250],
    ['M-GEN-03 enter total 7 × $3', 'general', { quantity: 7, measurementMode: 'total', unitPrice: 3 }, 21],
    ['M-GEN-04 3 × 19.99, −15%, +8.25%', 'general', { quantity: 3, unitPrice: 19.99, discountPercent: 15, taxPercent: 8.25 }, 55.18],
    ['M-QTY-01 12 × $2.50', 'quantity', { quantity: 12, unitPrice: 2.5 }, 30],
    ['M-QTY-02 total $99.99', 'quantity', { quantity: 12, priceMode: 'total', totalPrice: 99.99 }, 99.99],
    ['M-QTY-03 12 × 2.50 +18%', 'quantity', { quantity: 12, unitPrice: 2.5, taxPercent: 18 }, 35.4],
    ['M-SVC-01 1 × $150', 'service', { quantity: 1, unitPrice: 150 }, 150],
    ['M-SVC-02 2.5 × $80', 'service', { quantity: 2.5, unitPrice: 80 }, 200],
    ['M-SVC-03 100% discount', 'service', { quantity: 1, unitPrice: 150, discountPercent: 100, taxPercent: 5 }, 0],
    ['M-SVC-04 total $500 −10% +5%', 'service', { quantity: 1, priceMode: 'total', totalPrice: 500, discountPercent: 10, taxPercent: 5 }, 472.5],
    ['M-WGT-01 10 kg × $5', 'weight', { weight: 10, unitPrice: 5 }, 50],
    ['M-WGT-02 2.5 lb × $3.20', 'weight', { weight: 2.5, unitPrice: 3.2 }, 8],
    ['M-WGT-03 750 g × $0.02', 'weight', { weight: 750, unitPrice: 0.02 }, 15],
    ['M-WGT-04 4.75 oz × $1.10 = 5.225', 'weight', { weight: 4.75, unitPrice: 1.1 }, 5.23],
    ['M-WGT-05 total $45', 'weight', { weight: 10, priceMode: 'total', totalPrice: 45 }, 45],
    ['M-WGT-06 enter total 12 × $2', 'weight', { weight: 12, measurementMode: 'total', unitPrice: 2 }, 24],
    ['M-LEN-01 15 m × $4', 'length', { length: 15, unitPrice: 4 }, 60],
    ['M-LEN-02 36 in × $0.50', 'length', { length: 36, unitPrice: 0.5 }, 18],
    ['M-LEN-03 3.5 ft × $12.40', 'length', { length: 3.5, unitPrice: 12.4 }, 43.4],
    ['M-LEN-04 enter total 20 × $1.50', 'length', { length: 20, measurementMode: 'total', unitPrice: 1.5 }, 30],
    ['M-ARE-01 12 × 12 m × $10', 'area', { length: 12, width: 12, unitPrice: 10 }, 1440],
    ['M-ARE-02 enter total 144 m² × $10', 'area', { measurementMode: 'total', totalMeasurement: 144, length: 99, width: 99, unitPrice: 10 }, 1440],
    ['M-ARE-03 10.5 × 8.25 ft × $3.99', 'area', { length: 10.5, width: 8.25, unitPrice: 3.99 }, 345.63],
    ['M-ARE-04 5 × 4 m, total $400', 'area', { length: 5, width: 4, priceMode: 'total', totalPrice: 400 }, 400],
    ['M-VOL-01 2 × 3 × 4 m × $5', 'volume', { length: 2, width: 3, height: 4, unitPrice: 5 }, 120],
    ['M-VOL-02 enter total 24 m³ × $5', 'volume', { measurementMode: 'total', totalMeasurement: 24, unitPrice: 5 }, 120],
    ['M-VOL-03 50 × 40 × 30 cm × $0.01', 'volume', { length: 50, width: 40, height: 30, unitPrice: 0.01 }, 600],
    ['M-VOL-04 24 m³ × $5 −10% +20%', 'volume', { length: 2, width: 3, height: 4, unitPrice: 5, discountPercent: 10, taxPercent: 20 }, 129.6],
    ['M-TIM-01 8 hour × $45', 'time', { quantity: 8, unitPrice: 45 }, 360],
    ['M-TIM-02 90 minute × $1.50', 'time', { quantity: 90, unitPrice: 1.5 }, 135],
    ['M-TIM-03 2 day × $300', 'time', { quantity: 2, unitPrice: 300 }, 600],
    ['M-TIM-04 total $300', 'time', { quantity: 8, priceMode: 'total', totalPrice: 300 }, 300],
    ['M-TIM-05 enter total 6 × $50', 'time', { quantity: 6, measurementMode: 'total', unitPrice: 50 }, 300],
    ['M-CUS-01 4 × $12.50', 'custom', { quantity: 4, unitPrice: 12.5 }, 50],
    ['M-CUS-02 4 × $12.50 +10%', 'custom', { quantity: 4, unitPrice: 12.5, taxPercent: 10 }, 55],
    ['M-REF-05 $100 −10% +5%', 'general', { quantity: 1, unitPrice: 100, discountPercent: 10, taxPercent: 5 }, 94.5],
  ])('%s', (_name, method, overrides, expected) => {
    expect(priced(method, line(overrides)).lineTotal).toBe(expected);
  });
});

/** The QA saved invoices (PDF/*.data.json inputs), with QA's grand totals as literals. */
const QA_INVOICES: { name: string; method: InvoiceTypeId; lines: Partial<InvoiceItemInput>[]; totals: [number, number, number, number] }[] = [
  {
    name: 'INV-GEN QA-973269-2',
    method: 'general',
    lines: [
      { quantity: 5, unitPrice: 20 },
      { quantity: 3, unitPrice: 19.99, discountPercent: 15, taxPercent: 8.25 },
      { quantity: 1, priceMode: 'total', totalPrice: 250, taxPercent: 5 },
    ],
    totals: [409.97, 9, 16.71, 417.68],
  },
  {
    name: 'INV-WGT QA-973269-5',
    method: 'weight',
    lines: [
      { weight: 10, unitPrice: 5 },
      { weight: 2.5, unitPrice: 3.2, taxPercent: 5 },
      { weight: 750, unitPrice: 0.02, discountPercent: 10 },
      { weight: 4.75, unitPrice: 1.1 },
      { weight: 10, priceMode: 'total', totalPrice: 45 },
    ],
    totals: [123.23, 1.5, 0.4, 122.13],
  },
  {
    name: 'INV-ARE QA-973269-6',
    method: 'area',
    lines: [
      { length: 12, width: 12, unitPrice: 10 },
      { measurementMode: 'total', totalMeasurement: 20, unitPrice: 25, taxPercent: 10 },
      { length: 10.5, width: 8.25, unitPrice: 3.99 },
      { length: 5, width: 4, priceMode: 'total', totalPrice: 400, discountPercent: 5 },
    ],
    totals: [2685.63, 20, 50, 2715.63],
  },
  {
    name: 'INV-VOL QA-973269-7',
    method: 'volume',
    lines: [
      { length: 2, width: 3, height: 4, unitPrice: 5 },
      { measurementMode: 'total', totalMeasurement: 24, unitPrice: 5 },
      { length: 50, width: 40, height: 30, unitPrice: 0.01 },
      { length: 2, width: 3, height: 4, unitPrice: 5, discountPercent: 10, taxPercent: 20 },
    ],
    totals: [960, 12, 21.6, 969.6],
  },
  {
    name: 'INV-VOL edited (line 1 $5 → $6, QA INV-16)',
    method: 'volume',
    lines: [
      { length: 2, width: 3, height: 4, unitPrice: 6 },
      { measurementMode: 'total', totalMeasurement: 24, unitPrice: 5 },
      { length: 50, width: 40, height: 30, unitPrice: 0.01 },
      { length: 2, width: 3, height: 4, unitPrice: 5, discountPercent: 10, taxPercent: 20 },
    ],
    totals: [984, 12, 21.6, 993.6],
  },
  {
    name: 'INV-TIM QA-973269-8',
    method: 'time',
    lines: [
      { quantity: 8, unitPrice: 45 },
      { quantity: 90, unitPrice: 1.5 },
      { quantity: 2, unitPrice: 300, taxPercent: 5 },
      { quantity: 8, priceMode: 'total', totalPrice: 300 },
    ],
    totals: [1395, 0, 30, 1425],
  },
  {
    name: 'INV-LEN QB-588074-2 (EUR)',
    method: 'length',
    lines: [
      { length: 15, unitPrice: 4 },
      { length: 36, unitPrice: 0.5 },
      { length: 3.5, unitPrice: 12.4, discountPercent: 10, taxPercent: 19 },
      { length: 20, unitPrice: 0.75 },
    ],
    totals: [136.4, 4.34, 7.42, 139.48],
  },
  {
    name: 'INV-QTY QB-588074-3 (EUR)',
    method: 'quantity',
    lines: [
      { quantity: 3, unitPrice: 4.2 },
      { quantity: 7, unitPrice: 9.99, taxPercent: 7 },
      { quantity: 24, unitPrice: 1.15, discountPercent: 2.5 },
    ],
    totals: [110.13, 0.69, 4.9, 114.34],
  },
  {
    name: 'INV-SVC QB-588074-4 (EUR, 100% discount, €9.999 bn line)',
    method: 'service',
    lines: [
      { quantity: 1, unitPrice: 150 },
      { quantity: 1, unitPrice: 150, discountPercent: 100, taxPercent: 5 },
      { quantity: 1, priceMode: 'total', totalPrice: 9_999_000_000 },
      { quantity: 2.5, unitPrice: 80, taxPercent: 19 },
    ],
    totals: [9_999_000_500, 150, 38, 9_999_000_388],
  },
  {
    name: 'INV-CUS QB-588074-5 (EUR, 1.5 × 33.333)',
    method: 'custom',
    lines: [
      { quantity: 4, unitPrice: 12.5, taxPercent: 10 },
      { quantity: 1.5, unitPrice: 33.333 },
    ],
    totals: [100, 0, 5, 105],
  },
  {
    name: 'INV-LONG QB-588074-6 (22 lines)',
    method: 'general',
    lines: Array.from({ length: 22 }, (_, index) => {
      const n = index + 1;
      // Every 3rd line has 19% tax, every 4th 7.5% discount (as in the QA data).
      return { quantity: n, unitPrice: 1234.56, taxPercent: n % 3 === 0 ? 19 : null, discountPercent: n % 4 === 0 ? 7.5 : null };
    }),
    totals: [312343.68, 5555.52, 19492.48, 326280.64],
  },
];

describe('QA saved invoices: totals across multiple lines (literal expected values)', () => {
  it.each(QA_INVOICES)('$name', ({ method, lines, totals }) => {
    const items = lines.map(line);
    const [subtotal, discountTotal, taxTotal, grandTotal] = totals;
    // The draft preview (Review screen) and the sum of frozen line snapshots (Detail/PDF) must agree with QA.
    expect(calculateInvoiceTotals(items.map(toLineCalcInput), method)).toEqual({ subtotal, discountTotal, taxTotal, grandTotal });
    expect(sumInvoiceTotals(items.map((item) => priced(method, item)))).toEqual({ subtotal, discountTotal, taxTotal, grandTotal });
  });
});

describe('rounding: half-up to cents at exact half-cent values', () => {
  it.each<[string, InvoiceTypeId, Partial<InvoiceItemInput>, [number, number, number, number]]>([
    // Bugs found by this suite: the old binary rounding gave one cent less for each of these.
    ['3 × 333.335 = 1000.005 → 1000.01', 'general', { quantity: 3, unitPrice: 333.335 }, [1000.01, 0, 0, 1000.01]],
    ['75% of 39,183.10 = 29,387.325 → 29,387.33', 'general', { quantity: 99.253, unitPrice: 394.78, discountPercent: 75 }, [39183.1, 29387.33, 0, 9795.77]],
    ['6837 × 22,209.905 = 151,849,120.485 → .49', 'general', { quantity: 6837, unitPrice: 22209.905, taxPercent: 1.1 }, [151849120.49, 0, 1670340.33, 153519460.82]],
    // Large values with more than 15 significant digits: must not double-round (an intermediate "cleaned" value got this wrong).
    ['28,013.457 × 66,228.6442 = 1,855,293,276.4649992… → .46', 'general', { quantity: 28013.457, unitPrice: 66228.6442 }, [1855293276.46, 0, 0, 1855293276.46]],
    ['21,359.624244 × 78,642.3344 → .45', 'general', { quantity: 21359.624244, unitPrice: 78642.3344 }, [1679770712.45, 0, 0, 1679770712.45]],
    ['tax 29% of 3,591.50 = 1,041.535 → 1,041.54', 'general', { quantity: 46, unitPrice: 524, discountPercent: 85.1, taxPercent: 29 }, [24104, 20512.5, 1041.54, 4633.04]],
    // Already-correct boundaries from the QA report.
    ['4.75 × 1.10 = 5.225 → 5.23', 'weight', { weight: 4.75, unitPrice: 1.1 }, [5.23, 0, 0, 5.23]],
    ['8.9955 → 9.00', 'general', { quantity: 1, unitPrice: 8.9955 }, [9, 0, 0, 9]],
    ['1.5 × 33.333 = 49.9995 → 50.00', 'custom', { quantity: 1.5, unitPrice: 33.333 }, [50, 0, 0, 50]],
    ['1.005 → 1.01', 'general', { quantity: 1, unitPrice: 1.005 }, [1.01, 0, 0, 1.01]],
    ['2.5025 → 2.50 (below half)', 'general', { quantity: 2.5, unitPrice: 1.001 }, [2.5, 0, 0, 2.5]],
    ['0.0049 → 0.00', 'general', { quantity: 1, unitPrice: 0.0049 }, [0, 0, 0, 0]],
    ['area 1.5 × 1.5 m = 2.25 m² × 3.33 = 7.4925 → 7.49', 'area', { length: 1.5, width: 1.5, unitPrice: 3.33 }, [7.49, 0, 0, 7.49]],
    ['volume 0.5³ = 0.125 m³ × 0.1 = 0.0125 → 0.01', 'volume', { length: 0.5, width: 0.5, height: 0.5, unitPrice: 0.1 }, [0.01, 0, 0, 0.01]],
  ])('%s', (_name, method, overrides, [subtotal, discountAmount, taxAmount, lineTotal]) => {
    const result = priced(method, line(overrides));
    expect([result.subtotal, result.discountAmount, result.taxAmount, result.lineTotal]).toEqual([subtotal, discountAmount, taxAmount, lineTotal]);
  });
});

describe('zero, discount boundaries, tax with discount, large values', () => {
  it.each<[string, Partial<InvoiceItemInput>, [number, number, number, number]]>([
    ['free line ($0 unit price)', { quantity: 5, unitPrice: 0, taxPercent: 20 }, [0, 0, 0, 0]],
    ['0% discount and 0% tax', { quantity: 2, unitPrice: 10, discountPercent: 0, taxPercent: 0 }, [20, 0, 0, 20]],
    ['100% discount leaves no tax to charge', { quantity: 2, unitPrice: 10, discountPercent: 100, taxPercent: 20 }, [20, 20, 0, 0]],
    ['99.99% discount', { quantity: 1, unitPrice: 100, discountPercent: 99.99 }, [100, 99.99, 0, 0.01]],
    ['tax is charged on the discounted amount', { quantity: 1, unitPrice: 100, discountPercent: 10, taxPercent: 5 }, [100, 10, 4.5, 94.5]],
    ['fractional percentages', { quantity: 1, unitPrice: 200, discountPercent: 12.5, taxPercent: 7.25 }, [200, 25, 12.69, 187.69]],
    ['100% tax', { quantity: 1, unitPrice: 50, taxPercent: 100 }, [50, 0, 50, 100]],
    ['largest accepted line (QA V-24)', { quantity: 99_999_999, unitPrice: 99.99 }, [9_998_999_900.01, 0, 0, 9_998_999_900.01]],
    ['6-decimal quantity × 4-decimal price', { quantity: 1.234567, unitPrice: 9.8765 }, [12.19, 0, 0, 12.19]],
    ['total item price ignores the quantity', { quantity: 1000, priceMode: 'total', totalPrice: 12.34, unitPrice: 999 }, [12.34, 0, 0, 12.34]],
  ])('%s', (_name, overrides, [subtotal, discountAmount, taxAmount, lineTotal]) => {
    const result = priced('general', line(overrides));
    expect([result.subtotal, result.discountAmount, result.taxAmount, result.lineTotal]).toEqual([subtotal, discountAmount, taxAmount, lineTotal]);
  });

  it('Enter Total never multiplies stale dimensions (area/volume)', () => {
    expect(priced('area', line({ measurementMode: 'total', totalMeasurement: 10, length: 50, width: 50, unitPrice: 2 })).subtotal).toBe(20);
    expect(priced('volume', line({ measurementMode: 'total', totalMeasurement: 3, length: 9, width: 9, height: 9, unitPrice: 2 })).subtotal).toBe(6);
  });

  it('cross-family units are labels only: a weight line with unit "m" still prices weight × price', () => {
    expect(priced('weight', line({ weight: 10, weightUnit: 'm', unitPrice: 5 })).lineTotal).toBe(50);
  });
});

describe('payments and remaining balance (literal expected values)', () => {
  it('partial, full and over-payment', () => {
    expect(summarizeInvoicePayments(122.13, [{ amount: 50 }])).toEqual({ grandTotal: 122.13, amountPaid: 50, remaining: 72.13, overpaid: 0 });
    expect(summarizeInvoicePayments(1425, [{ amount: 425 }])).toEqual({ grandTotal: 1425, amountPaid: 425, remaining: 1000, overpaid: 0 });
    expect(summarizeInvoicePayments(139.48, [{ amount: 100 }, { amount: 39.48 }])).toEqual({ grandTotal: 139.48, amountPaid: 139.48, remaining: 0, overpaid: 0 });
    expect(summarizeInvoicePayments(100, [{ amount: 60 }, { amount: 60 }])).toEqual({ grandTotal: 100, amountPaid: 120, remaining: 0, overpaid: 20 });
  });

  it('no float drift when summing cents', () => {
    expect(summarizeInvoicePayments(0.3, [{ amount: 0.1 }, { amount: 0.2 }]).remaining).toBe(0);
    expect(remainingBalance(114.34, 50)).toBe(64.34);
    expect(overpaidAmount(10, 10.01)).toBe(0.01);
  });

  it('editing a payment is capped at the grand total minus the other payments', () => {
    const summary = summarizeInvoicePayments(100, [{ amount: 30 }, { amount: 20 }]);
    expect(editablePaymentCap(summary, 20)).toBe(70);
    expect(editablePaymentCap(summarizeInvoicePayments(0.3, [{ amount: 0.1 }, { amount: 0.2 }]), 0.2)).toBe(0.2);
  });
});

describe('fuzz: every pricing method against the exact-decimal oracle', () => {
  type Generator = (random: () => number) => { method: InvoiceTypeId; input: Partial<InvoiceItemInput>; oracle: OracleLine };
  const pct = (random: () => number, chance: number, maxWhole: number) =>
    random() < chance ? randomDecimalText(random, maxWhole, 2) : null;

  const generators: Record<string, Generator> = {
    quantity: (random) => {
      const method = (['general', 'quantity', 'service', 'custom', 'time'] as const)[Math.floor(random() * 5)];
      const quantity = randomDecimalText(random, random() < 0.5 ? 100 : 100_000, 6);
      const unitPrice = randomDecimalText(random, random() < 0.5 ? 1000 : 100_000, 4);
      return { method, input: { quantity: Number(quantity), unitPrice: Number(unitPrice) }, oracle: { factors: [quantity], unitPrice } };
    },
    weight: (random) => {
      const weight = randomDecimalText(random, 10_000, 6);
      const unitPrice = randomDecimalText(random, 1000, 4);
      return { method: 'weight', input: { weight: Number(weight), unitPrice: Number(unitPrice) }, oracle: { factors: [weight], unitPrice } };
    },
    length: (random) => {
      const length = randomDecimalText(random, 10_000, 6);
      const unitPrice = randomDecimalText(random, 1000, 4);
      return { method: 'length', input: { length: Number(length), unitPrice: Number(unitPrice) }, oracle: { factors: [length], unitPrice } };
    },
    area: (random) => {
      const [l, w] = [randomDecimalText(random, 1000, 3), randomDecimalText(random, 1000, 3)];
      const unitPrice = randomDecimalText(random, 1000, 2);
      return { method: 'area', input: { length: Number(l), width: Number(w), unitPrice: Number(unitPrice) }, oracle: { factors: [l, w], unitPrice } };
    },
    volume: (random) => {
      const [l, w, h] = [randomDecimalText(random, 100, 2), randomDecimalText(random, 100, 2), randomDecimalText(random, 100, 2)];
      const unitPrice = randomDecimalText(random, 1000, 2);
      return {
        method: 'volume',
        input: { length: Number(l), width: Number(w), height: Number(h), unitPrice: Number(unitPrice) },
        oracle: { factors: [l, w, h], unitPrice },
      };
    },
    enterTotal: (random) => {
      const method = random() < 0.5 ? 'area' : 'volume';
      const total = randomDecimalText(random, 100_000, 6);
      const unitPrice = randomDecimalText(random, 1000, 4);
      return {
        method,
        input: { measurementMode: 'total', totalMeasurement: Number(total), length: 77, width: 77, height: 77, unitPrice: Number(unitPrice) },
        oracle: { factors: [total], unitPrice },
      };
    },
    totalItemPrice: (random) => {
      const totalPrice = randomDecimalText(random, 1_000_000, 4);
      return {
        method: 'general',
        input: { quantity: 3, priceMode: 'total', totalPrice: Number(totalPrice), unitPrice: 999 },
        oracle: { factors: ['3'], totalPrice },
      };
    },
  };

  it.each(Object.keys(generators))('%s lines (20,000 cases each, with random discount and tax)', (kind) => {
    const random = seededRandom(kind.length * 7919 + 17);
    const mismatches: unknown[] = [];
    for (let i = 0; i < 20000; i += 1) {
      const { method, input, oracle } = generators[kind](random);
      const discountPercent = pct(random, 0.5, 100);
      const taxPercent = pct(random, 0.5, 30);
      const app = priced(method, line({ ...input, discountPercent: discountPercent ? Number(discountPercent) : null, taxPercent: taxPercent ? Number(taxPercent) : null }));
      const expected = oracleLine({ ...oracle, discountPercent, taxPercent });
      if (
        app.subtotal !== expected.subtotal ||
        app.discountAmount !== expected.discountAmount ||
        app.taxAmount !== expected.taxAmount ||
        app.lineTotal !== expected.lineTotal
      ) {
        mismatches.push({ method, input, discountPercent, taxPercent, app, expected: { ...expected, cents: undefined } });
      }
    }
    expect(mismatches.slice(0, 5)).toEqual([]);
  });

  it('multi-line invoice totals equal the exact sum of the exact lines (2,000 invoices)', () => {
    const random = seededRandom(424242);
    const kinds = Object.keys(generators);
    for (let i = 0; i < 2000; i += 1) {
      const method: InvoiceTypeId = 'general';
      const items: InvoiceItemInput[] = [];
      const expectedLines = [];
      const count = 1 + Math.floor(random() * 8);
      for (let j = 0; j < count; j += 1) {
        const generated = generators[kinds[0]](random);
        const discountPercent = pct(random, 0.4, 100);
        const taxPercent = pct(random, 0.4, 30);
        items.push(line({ ...generated.input, discountPercent: discountPercent ? Number(discountPercent) : null, taxPercent: taxPercent ? Number(taxPercent) : null }));
        expectedLines.push(oracleLine({ ...generated.oracle, discountPercent, taxPercent }));
      }
      const expected = oracleInvoiceTotals(expectedLines);
      if (expected.grandTotal > 9_999_999_999.99) {
        continue;
      }
      expect(calculateInvoiceTotals(items.map(toLineCalcInput), method)).toEqual(expected);
    }
  });
});

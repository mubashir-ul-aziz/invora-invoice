import { amountToCents, centsToAmount, decimalFromNumber, decimalToCents, percentOfCents, productInCents } from '../exactDecimal';

describe('exactDecimal', () => {
  it('recovers the exact decimal a number was written as', () => {
    expect(decimalFromNumber(0.1)).toEqual({ units: 1n, scale: 1 });
    expect(decimalFromNumber(333.335)).toEqual({ units: 333335n, scale: 3 });
    expect(decimalFromNumber(12)).toEqual({ units: 12n, scale: 0 });
    expect(decimalFromNumber(-2.5)).toEqual({ units: -25n, scale: 1 });
    expect(decimalFromNumber(1e-7)).toEqual({ units: 1n, scale: 7 });
    expect(decimalFromNumber(1e21)).toEqual({ units: 10n ** 21n, scale: 0 });
    expect(decimalFromNumber(1.5e-7)).toEqual({ units: 15n, scale: 8 });
  });

  it('rejects non-finite numbers', () => {
    expect(() => decimalFromNumber(NaN)).toThrow(RangeError);
    expect(() => decimalFromNumber(Infinity)).toThrow(RangeError);
  });

  it('rounds half-up to cents on the exact value', () => {
    expect(productInCents([3, 333.335])).toBe(100001n); // 1000.005 → 1000.01
    expect(productInCents([28013.457, 66228.6442])).toBe(185529327646n); // ….4649992 → .46
    expect(productInCents([1.001, 2.5])).toBe(250n); // 2.5025 → 2.50
    expect(productInCents([0.0049])).toBe(0n);
    expect(productInCents([0.005])).toBe(1n);
    expect(productInCents([10.5, 8.25, 3.99])).toBe(34563n); // 345.63375
    expect(decimalToCents({ units: -1005n, scale: 3 })).toBe(-101n); // half away from zero
  });

  it('takes a percentage of a cent amount exactly', () => {
    expect(percentOfCents(3918310n, 75)).toBe(2938733n); // 29,387.325 → .33
    expect(percentOfCents(10000n, 8.25)).toBe(825n);
    expect(percentOfCents(5997n, 15)).toBe(900n); // 8.9955 → 9.00
    expect(percentOfCents(12345n, 0)).toBe(0n);
    expect(percentOfCents(12345n, 100)).toBe(12345n);
  });

  it('converts cents and amounts both ways', () => {
    expect(centsToAmount(100001n)).toBe(1000.01);
    expect(centsToAmount(999900038800n)).toBe(9999000388);
    expect(amountToCents(0.1 + 0.2)).toBe(30n);
    expect(amountToCents(9_999_999_999.99)).toBe(999_999_999_999n);
  });
});

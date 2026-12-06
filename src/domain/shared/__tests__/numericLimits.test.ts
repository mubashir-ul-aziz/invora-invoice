import {
  decimalLimitMessage,
  formatLimit,
  isMoneyWithinLimit,
  MEASURE_LIMIT,
  MONEY_LIMIT,
  PRICE_LIMIT,
} from '../numericLimits';

describe('numeric limits (BUG-06)', () => {
  it('documents the limits', () => {
    expect(MONEY_LIMIT).toEqual({ max: 9_999_999_999.99, decimals: 2 });
    // M-09: every typed number allows at most 2 decimal places.
    expect(PRICE_LIMIT).toEqual({ max: 9_999_999_999.99, decimals: 2 });
    expect(MEASURE_LIMIT).toEqual({ max: 99_999_999, decimals: 2 });
  });

  it('formats limits for messages without exponent notation', () => {
    expect(formatLimit(9_999_999_999.99)).toBe('9,999,999,999.99');
    expect(formatLimit(99_999_999)).toBe('99,999,999');
  });

  it('accepts values at the boundary, exactly as typed', () => {
    expect(decimalLimitMessage('9999999999.99', MONEY_LIMIT, 'Amount')).toBeNull();
    expect(decimalLimitMessage('12.34', PRICE_LIMIT, 'Unit price')).toBeNull();
    expect(decimalLimitMessage('99999999', MEASURE_LIMIT, 'Quantity')).toBeNull();
    expect(decimalLimitMessage('0.01', MEASURE_LIMIT, 'Quantity')).toBeNull();
  });

  it('rejects values above the maximum, including QA\'s 1e16 and 1e21 inputs', () => {
    expect(decimalLimitMessage('10000000000', MONEY_LIMIT, 'Amount')).toBe("Amount can't be more than 9,999,999,999.99.");
    expect(decimalLimitMessage('10000000000000000.01', PRICE_LIMIT, 'Unit price')).toBe(
      "Unit price can't be more than 9,999,999,999.99.",
    );
    expect(decimalLimitMessage('1000000000000000000000', PRICE_LIMIT, 'Unit price')).toBe(
      "Unit price can't be more than 9,999,999,999.99.",
    );
    expect(decimalLimitMessage('100000000', MEASURE_LIMIT, 'Quantity')).toBe("Quantity can't be more than 99,999,999.");
  });

  it('rejects extra decimal places instead of rounding them away', () => {
    expect(decimalLimitMessage('100.001', MONEY_LIMIT, 'Amount')).toBe('Use at most 2 decimal places');
    expect(decimalLimitMessage('12.345', PRICE_LIMIT, 'Unit price')).toBe('Use at most 2 decimal places');
    expect(decimalLimitMessage('1.234', MEASURE_LIMIT, 'Quantity')).toBe('Use at most 2 decimal places');
  });

  it('leaves malformed text to each field\'s existing "Enter a valid…" rule', () => {
    expect(decimalLimitMessage('abc', MONEY_LIMIT, 'Amount')).toBeNull();
    expect(decimalLimitMessage('1e21', MONEY_LIMIT, 'Amount')).toBeNull();
  });

  it('treats non-finite or negative calculated money as out of range', () => {
    expect(isMoneyWithinLimit(9_999_999_999.99)).toBe(true);
    expect(isMoneyWithinLimit(10_000_000_000)).toBe(false);
    expect(isMoneyWithinLimit(Infinity)).toBe(false);
    expect(isMoneyWithinLimit(NaN)).toBe(false);
    expect(isMoneyWithinLimit(-1)).toBe(false);
  });
});

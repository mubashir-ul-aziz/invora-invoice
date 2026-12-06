import {
  acceptDecimalKeystroke,
  DECIMAL_PLACES_MESSAGE,
  decimalLimitMessage,
  isValidDecimalText,
  malformedDecimalMessage,
  normalizeDecimalText,
  parseDecimalText,
  percentTextMessage,
  PRICE_LIMIT,
  THOUSANDS_SEPARATOR_MESSAGE,
} from '../numericLimits';

describe('decimal input rules (M-09)', () => {
  it('reads a single comma as the decimal mark', () => {
    expect(normalizeDecimalText('12,50')).toBe('12.50');
    expect(normalizeDecimalText(' 1,5 ')).toBe('1.5');
    expect(parseDecimalText('12,50')).toBe(12.5);
    expect(isValidDecimalText('12,50', PRICE_LIMIT)).toBe(true);
  });

  it('keeps rejecting thousands separators with a clear message', () => {
    expect(normalizeDecimalText('1,000')).toBe('1,000');
    expect(parseDecimalText('1,000')).toBeNull();
    expect(malformedDecimalMessage('1,000', 'Enter a valid price.')).toBe(THOUSANDS_SEPARATOR_MESSAGE);
    expect(malformedDecimalMessage('12,345,678', 'Enter a valid price.')).toBe(THOUSANDS_SEPARATOR_MESSAGE);
    expect(malformedDecimalMessage('abc', 'Enter a valid price.')).toBe('Enter a valid price.');
  });

  it('allows 1, 1.0, 1.2 and 1.23 but not 1.234', () => {
    for (const ok of ['1', '1.0', '1.2', '1.23', '1,23']) {
      expect(decimalLimitMessage(ok, PRICE_LIMIT, 'Price')).toBeNull();
    }
    expect(decimalLimitMessage('1.234', PRICE_LIMIT, 'Price')).toBe(DECIMAL_PLACES_MESSAGE);
    expect(DECIMAL_PLACES_MESSAGE).toBe('Use at most 2 decimal places');
  });

  it('applies the same rule to percentages', () => {
    expect(percentTextMessage('7,5', 'range')).toBeNull();
    expect(percentTextMessage('7.25', 'range')).toBeNull();
    expect(percentTextMessage('7.255', 'range')).toBe(DECIMAL_PLACES_MESSAGE);
    expect(percentTextMessage('101', 'range')).toBe('range');
  });

  it('ignores a typed third decimal digit but lets a paste through for the schema to explain', () => {
    expect(acceptDecimalKeystroke('1.23', '1.234')).toBe('1.23');
    expect(acceptDecimalKeystroke('1,23', '1,234')).toBe('1,234'); // reads as a thousands separator: reported, not cut
    expect(acceptDecimalKeystroke('1.2', '1.23')).toBe('1.23');
    expect(acceptDecimalKeystroke('', '1.2345')).toBe('1.2345');
    expect(acceptDecimalKeystroke('12', '123')).toBe('123');
  });
});

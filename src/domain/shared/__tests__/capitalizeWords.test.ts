import { capitalizeWords } from '../capitalizeWords';

describe('capitalizeWords', () => {
  it.each([
    ['metriqo trading', 'Metriqo Trading'],
    ['shop 12, main road, karachi', 'Shop 12, Main Road, Karachi'],
    ['premium cotton fabric', 'Premium Cotton Fabric'],
  ])('capitalizes the first letter of every word: %s', (input, expected) => {
    expect(capitalizeWords(input)).toBe(expected);
  });

  it('preserves the rest of each word so acronyms and brand casing survive', () => {
    expect(capitalizeWords('ABC traders')).toBe('ABC Traders');
    expect(capitalizeWords('McDonald iPhone case')).toBe('McDonald iPhone Case');
    expect(capitalizeWords('LED bulb 12W')).toBe('LED Bulb 12W');
  });

  it('only capitalizes words that are entirely lower case, so iPad stays iPad (L-03)', () => {
    expect(capitalizeWords('iPad stand')).toBe('iPad Stand');
    expect(capitalizeWords('eBay order for mcdonald')).toBe('eBay Order For Mcdonald');
    expect(capitalizeWords('(iPad) cover')).toBe('(iPad) Cover');
    expect(capitalizeWords('ÉLAN étoile')).toBe('ÉLAN Étoile');
  });

  it('skips leading punctuation and leaves digit-led words alone', () => {
    expect(capitalizeWords('(karachi) "premium" 12th street')).toBe('(Karachi) "Premium" 12th Street');
    expect(capitalizeWords('p/o box 7')).toBe('P/o Box 7');
  });

  it('keeps whitespace, including newlines in multi-line addresses, exactly as typed', () => {
    expect(capitalizeWords('  shop 12\nmain road\tkarachi ')).toBe('  Shop 12\nMain Road\tKarachi ');
  });

  it('handles missing and empty values safely', () => {
    expect(capitalizeWords(null)).toBeNull();
    expect(capitalizeWords(undefined)).toBeUndefined();
    expect(capitalizeWords('')).toBe('');
  });

  it('leaves uncased scripts unchanged and never expands a character', () => {
    expect(capitalizeWords('کراچی بازار')).toBe('کراچی بازار');
    expect(capitalizeWords('ßtraße')).toBe('ßtraße');
    expect(capitalizeWords('élan café')).toBe('Élan Café');
  });
});

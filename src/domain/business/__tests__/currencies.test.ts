import { businessFormSchema } from '../combinedForm';
import { currencyOptionLabel, isSupportedCurrencyCode, SUPPORTED_CURRENCIES } from '../currencies';
import { formatCurrency } from '../currency';
import { businessProfileFormSchema, invoiceSettingsFormSchema } from '../validation';

/** BUG-08 — currency is chosen from valid ISO 4217 codes, never free text that is truncated or invented. */
describe('supported currencies (BUG-08)', () => {
  it('has unique, well-formed codes and names', () => {
    const codes = SUPPORTED_CURRENCIES.map((currency) => currency.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const currency of SUPPORTED_CURRENCIES) {
      expect(currency.code).toMatch(/^[A-Z]{3}$/);
      expect(currency.name.length).toBeGreaterThan(0);
    }
  });

  it('includes every currency the app already has a symbol for, and the default USD', () => {
    for (const code of ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'MXN', 'EUR', 'GBP', 'JPY', 'CNY', 'INR', 'PKR', 'AED', 'SAR', 'ZAR', 'BRL', 'CHF', 'SEK', 'NOK', 'DKK']) {
      expect(isSupportedCurrencyCode(code)).toBe(true);
    }
  });

  it('rejects invented or truncated codes', () => {
    expect(isSupportedCurrencyCode('XYZ')).toBe(false);
    expect(isSupportedCurrencyCode('POU')).toBe(false);
    expect(isSupportedCurrencyCode('POUNDS')).toBe(false);
    expect(isSupportedCurrencyCode('')).toBe(false);
    expect(isSupportedCurrencyCode(null)).toBe(false);
  });

  it('labels known codes with their name and flags an unrecognised stored value without changing it', () => {
    expect(currencyOptionLabel('GBP')).toBe('GBP — British Pound');
    expect(currencyOptionLabel('POU')).toBe('POU — not a recognised currency');
  });
});

describe('currency validation in every business form schema (BUG-08)', () => {
  const schemas = {
    businessFormSchema: (currency: string) =>
      businessFormSchema.shape.currency.safeParse(currency),
    businessProfileFormSchema: (currency: string) => businessProfileFormSchema.shape.currency.safeParse(currency),
    invoiceSettingsFormSchema: (currency: string) => invoiceSettingsFormSchema.shape.currency.safeParse(currency),
  };

  it.each(Object.entries(schemas))('%s accepts supported codes (normalising case) and rejects others with a clear message', (_name, parse) => {
    const gbp = parse(' gbp ');
    expect(gbp.success && gbp.data).toBe('GBP');
    for (const invalid of ['XYZ', 'POUNDS', 'POU', 'US', '']) {
      const result = parse(invalid);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toBe('Choose a currency from the list.');
      }
    }
  });

  it('historical invoices with an unrecognised stored currency still format exactly as before', () => {
    expect(formatCurrency(12.5, 'POU')).toBe('POU12.50');
  });
});

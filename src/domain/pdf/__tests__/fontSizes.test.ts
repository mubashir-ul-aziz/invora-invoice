import { getPdfFontSizes } from '../fontSizes';

const original = { ...process.env };

beforeEach(() => {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('EXPO_PUBLIC_PDF_FONT_SIZE_')) delete process.env[key];
  }
});
afterAll(() => {
  process.env = original;
});

describe('getPdfFontSizes', () => {
  const defaults = { body: 10, small: 9, medium: 9.5, customerName: 11, businessName: 15, invoiceTitle: null, grandTotal: 12.5, footer: 8 };

  it('uses the defaults when nothing is set', () => {
    expect(getPdfFontSizes()).toEqual(defaults);
  });

  it('reads every size from its own variable', () => {
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_BODY = '11';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_SMALL = '10';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_MEDIUM = '10.5';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_CUSTOMER_NAME = '12';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_BUSINESS_NAME = '16';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_INVOICE_TITLE = '20';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_GRAND_TOTAL = '14';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_FOOTER = '9';
    expect(getPdfFontSizes()).toEqual({
      body: 11, small: 10, medium: 10.5, customerName: 12, businessName: 16, invoiceTitle: 20, grandTotal: 14, footer: 9,
    });
  });

  it('ignores blank or invalid values and limits extreme ones', () => {
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_BODY = '';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_SMALL = 'big';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_MEDIUM = '100';
    process.env.EXPO_PUBLIC_PDF_FONT_SIZE_FOOTER = '-3';
    expect(getPdfFontSizes()).toEqual({ ...defaults, medium: 14, footer: 6 });
  });
});

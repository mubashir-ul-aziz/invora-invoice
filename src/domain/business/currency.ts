import { DISPLAY_DECIMALS, formatTruncated } from '@/domain/shared/numberDisplay';

/**
 * Maps a business's stored 3-letter currency code (`BusinessProfile.currency`
 * / `InvoiceSettings.currency`, free-text per `InvoiceSettingsScreen`) to the
 * symbol shown throughout the app's money inputs and totals. Falls back to
 * the code itself (e.g. `"PKR"`) for a currency with no common symbol, and to
 * `"$"` when no currency is known yet (matches `EMPTY_BUSINESS_PROFILE_INPUT`'s
 * `'USD'` default) — so a screen mid-load never flashes a wrong symbol like
 * the previously hard-coded "£".
 */
const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  CAD: '$',
  AUD: '$',
  NZD: '$',
  SGD: '$',
  HKD: '$',
  MXN: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CNY: '¥',
  INR: '₹',
  PKR: '₨',
  AED: 'د.إ',
  SAR: '﷼',
  ZAR: 'R',
  BRL: 'R$',
  CHF: 'CHF',
  SEK: 'kr',
  NOK: 'kr',
  DKK: 'kr',
};

export function getCurrencySymbol(currency: string | null | undefined): string {
  if (!currency) return '$';
  return CURRENCY_SYMBOLS[currency.trim().toUpperCase()] ?? currency.trim().toUpperCase();
}

/**
 * Formats a money amount for display with the currency's symbol and
 * thousands separators — `formatCurrency(3000, 'EUR')` → `"€3,000.00"`,
 * negatives as `"-€42.50"`. Plain string math rather than `Intl.NumberFormat`
 * for the same reason as `domain/pdf/money.ts`: Hermes' bundled ICU data
 * doesn't reliably cover every currency, and the same amount must read the
 * same on every device. Only formats: decimals past the second are cut off,
 * never rounded (`domain/shared/numberDisplay.ts`), and the stored amount is
 * untouched.
 */
export function formatCurrency(amount: number, currency: string | null | undefined): string {
  const digits = formatAmount(amount);
  // Nothing left after truncation (-0.001) reads as plain zero, not "-$0.00".
  const sign = amount < 0 && digits !== '0.00' ? '-' : '';
  return `${sign}${getCurrencySymbol(currency)}${digits}`;
}

/**
 * A **unit price** for display. Same 2-decimal, truncated format as every other amount (TC-INV-024): a price saved
 * before M-09 with up to 4 decimals shows as `1.1234` → `"$1.12"`, while its line is still priced from 1.1234.
 */
export function formatUnitPrice(amount: number, currency: string | null | undefined): string {
  return formatCurrency(amount, currency);
}

/** `3000` → `"3,000.00"` — the unsigned, symbol-less half of `formatCurrency`, for layouts that render the symbol separately. */
export function formatAmount(amount: number): string {
  return formatTruncated(Math.abs(amount), DISPLAY_DECIMALS);
}

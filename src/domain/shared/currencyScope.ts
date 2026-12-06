/**
 * Shared rule for every money **aggregate** the app shows (Dashboard, Customers, Invoices list, Payment History):
 * amounts in different currencies are never added together. A total is scoped to one currency — the business's
 * display currency — and anything in another currency is left out and reported with a short note instead.
 *
 * Amounts with no currency (rows saved before `Invoice.currency` existed) count as the display currency, the same
 * way they are displayed. A null scope means "nothing to compare against": everything counts.
 */

export function normalizeCurrencyCode(code: string | null | undefined): string | null {
  const trimmed = code?.trim().toUpperCase();
  return trimmed ? trimmed : null;
}

/** True when an amount in `entryCurrency` may be added to a total shown in `scopeCurrency`. */
export function isInCurrencyScope(
  entryCurrency: string | null | undefined,
  scopeCurrency: string | null | undefined,
): boolean {
  const scope = normalizeCurrencyCode(scopeCurrency);
  const entry = normalizeCurrencyCode(entryCurrency);
  return scope === null || entry === null || entry === scope;
}

/**
 * `"Totals are in EUR. 2 invoices in other currencies aren't included."` — the note shown under any total that left
 * some rows out. `noun` is the singular word for what was excluded (`'invoice'`, `'payment'`).
 */
export function otherCurrencyNote(
  count: number,
  scopeCurrency: string | null | undefined,
  noun: string = 'invoice',
): string {
  const currency = normalizeCurrencyCode(scopeCurrency) ?? 'your business currency';
  const plural = count === 1 ? noun : `${noun}s`;
  return `Totals are in ${currency}. ${count} ${plural} in other currencies ${count === 1 ? "isn't" : "aren't"} included.`;
}

/** Splits rows into those that may be totalled in `scopeCurrency` and a count of the ones that may not. */
export function splitByCurrencyScope<T>(
  items: readonly T[],
  getCurrency: (item: T) => string | null | undefined,
  scopeCurrency: string | null | undefined,
): { inScope: T[]; otherCount: number } {
  const inScope = items.filter((item) => isInCurrencyScope(getCurrency(item), scopeCurrency));
  return { inScope, otherCount: items.length - inScope.length };
}

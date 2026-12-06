import { isInCurrencyScope, otherCurrencyNote, splitByCurrencyScope } from '../currencyScope';

describe('currencyScope (C-01)', () => {
  it('counts an amount only toward a total in the same currency', () => {
    expect(isInCurrencyScope('USD', 'USD')).toBe(true);
    expect(isInCurrencyScope(' usd ', 'USD')).toBe(true);
    expect(isInCurrencyScope('EUR', 'USD')).toBe(false);
  });

  it('treats a missing currency (legacy row) as the display currency, and a missing scope as "everything counts"', () => {
    expect(isInCurrencyScope(null, 'USD')).toBe(true);
    expect(isInCurrencyScope(undefined, 'EUR')).toBe(true);
    expect(isInCurrencyScope('EUR', null)).toBe(true);
  });

  it('splits rows into in-scope ones and a count of the others', () => {
    const rows = [{ c: 'USD' }, { c: 'EUR' }, { c: null }, { c: 'GBP' }];
    const { inScope, otherCount } = splitByCurrencyScope(rows, (r) => r.c, 'USD');
    expect(inScope).toEqual([{ c: 'USD' }, { c: null }]);
    expect(otherCount).toBe(2);
  });

  it('builds the same note the Dashboard shows', () => {
    expect(otherCurrencyNote(1, 'eur')).toBe("Totals are in EUR. 1 invoice in other currencies isn't included.");
    expect(otherCurrencyNote(2, 'USD', 'payment')).toBe(
      "Totals are in USD. 2 payments in other currencies aren't included.",
    );
    expect(otherCurrencyNote(3, null)).toBe(
      "Totals are in your business currency. 3 invoices in other currencies aren't included.",
    );
  });
});

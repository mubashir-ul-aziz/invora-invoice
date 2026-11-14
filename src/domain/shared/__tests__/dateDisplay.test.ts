import { formatDisplayDate } from '../dateDisplay';

/** BUG-19 — dates are shown with a month name, never as ambiguous numbers like 11/13/2026. */
describe('formatDisplayDate', () => {
  it('shows a calendar date with day, month name and year — never all-numeric', () => {
    const text = formatDisplayDate('2026-11-13');
    expect(text).toMatch(/13/);
    expect(text).toMatch(/Nov/);
    expect(text).toMatch(/2026/);
    expect(text).not.toMatch(/\d{1,2}\/\d{1,2}\/\d{2,4}/);
  });

  it('reads a calendar date as local midnight, so it never shifts a day across time zones', () => {
    expect(formatDisplayDate('2026-01-01')).toMatch(/\b1\b/);
    expect(formatDisplayDate('2026-01-01')).toMatch(/Jan/);
  });

  it('formats a full timestamp the same way', () => {
    const iso = new Date(2026, 10, 13, 15, 30).toISOString();
    expect(formatDisplayDate(iso)).toBe(formatDisplayDate('2026-11-13'));
  });

  it('returns unparseable input unchanged instead of "Invalid Date"', () => {
    expect(formatDisplayDate('not a date')).toBe('not a date');
  });
});

import { parseDateOrTimestamp } from './localDate';

/**
 * The one way a full date is shown across the app (BUG-19): day, short month
 * name and year in the device's own locale order — "13 Nov 2026" or
 * "Nov 13, 2026" — never the all-numeric "11/13/2026", which reads as a
 * different date in the UK. Only formats; stored dates (`YYYY-MM-DD`, or a
 * timestamp) are never changed. Unparseable input is returned as-is.
 */
export function formatDisplayDate(value: string): string {
  const date = parseDateOrTimestamp(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

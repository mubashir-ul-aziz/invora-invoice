/**
 * Calendar dates (`issueDate`, `dueDate`, `paymentDate`) are stored as plain
 * `YYYY-MM-DD` strings and mean a day on the device's own calendar. Never
 * build one with `toISOString()`, which gives the UTC day, and never parse one
 * with `new Date(value)`, which reads it as UTC midnight.
 */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The device-local calendar day of `date`, as `YYYY-MM-DD`. */
export function toLocalIsoDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Today on the device's calendar, as `YYYY-MM-DD`. */
export function todayLocalIso(now: Date = new Date()): string {
  return toLocalIsoDate(now);
}

/** Parses `YYYY-MM-DD` as local midnight. Null when `value` isn't in that form. */
export function parseLocalIsoDate(value: string): Date | null {
  const match = ISO_DATE.exec(value);
  if (!match) {
    return null;
  }
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day));
}

/**
 * For values that can be either kind of date: a calendar date is read as
 * local midnight, and a full timestamp keeps its own instant. An unparseable
 * value returns an Invalid Date, as `new Date(value)` does.
 */
export function parseDateOrTimestamp(value: string): Date {
  return parseLocalIsoDate(value) ?? new Date(value);
}

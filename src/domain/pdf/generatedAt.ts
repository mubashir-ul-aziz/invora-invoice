/**
 * The "Generated on" line printed in every invoice PDF page's footer:
 *
 *   Generated on: 22 Dec 2026 | 01:48 AM
 *
 * It is the device's local date and time at the moment the PDF file was rendered, read fresh for every render and
 * never stored with the invoice: it says when this copy was produced, not when the invoice was issued, so it never
 * touches the Invoice Date, Due Date or any Payment Date.
 *
 * Formatted by hand rather than with `Intl`/`toLocaleString`, whose output differs between Hermes builds and device
 * locales; the footer must read the same on every phone.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

const pad2 = (value: number) => String(value).padStart(2, '0');

/**
 * "22 Dec 2026 | 01:48 AM", in the device's local time zone. The day has no leading zero ("5 Dec 2026", like every
 * other date in the app); the hour always has two digits. 12-hour clock: midnight is 12:xx AM, noon 12:xx PM.
 */
export function formatGeneratedAt(date: Date): string {
  const hours = date.getHours();
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const meridiem = hours < 12 ? 'AM' : 'PM';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()} | ${pad2(hour12)}:${pad2(date.getMinutes())} ${meridiem}`;
}

/** The full footer label: "Generated on: 22 Dec 2026 | 01:48 AM". */
export function generatedOnLabel(date: Date): string {
  return `Generated on: ${formatGeneratedAt(date)}`;
}

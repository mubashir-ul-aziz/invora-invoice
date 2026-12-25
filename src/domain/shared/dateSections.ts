import { parseDateOrTimestamp } from '@/domain/shared/localDate';
/**
 * WhatsApp-style "Today / Yesterday / date" grouping, shared by the Customer
 * List and Invoice List screens (see `components/shared/DateSectionHeader`
 * for the centered pill that renders the label this produces).
 *
 * Consecutive rows sharing a calendar day collapse into one section. Sorted by
 * that date, each day appears once; in the Customer List's A-Z and Balance
 * orders a day can deliberately appear more than once.
 */

/** Calendar-day label for an ISO date/datetime string, relative to `now`. */
export function dateSectionLabel(isoDateOrDateTime: string, now: Date = new Date()): string {
  const date = parseDateOrTimestamp(isoDateOrDateTime);
  if (Number.isNaN(date.getTime())) {
    return isoDateOrDateTime;
  }

  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(date)) / (24 * 60 * 60 * 1000));

  if (dayDiff === 0) return 'Today';
  if (dayDiff === 1) return 'Yesterday';

  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: sameYear ? undefined : 'numeric',
  });
}

export interface DateSection<T> {
  /** "Today" / "Yesterday" / a formatted date — see `dateSectionLabel`. */
  title: string;
  data: T[];
}

/**
 * Groups a list into contiguous same-day sections, keeping its order. Only
 * merges *consecutive* items, so unless the list is sorted by the same date
 * `getIsoDate` reads, a single day's items can split across sections.
 */
export function groupByDateSection<T>(
  items: T[],
  getIsoDate: (item: T) => string,
  now: Date = new Date(),
): DateSection<T>[] {
  const sections: DateSection<T>[] = [];

  for (const item of items) {
    const title = dateSectionLabel(getIsoDate(item), now);
    const lastSection = sections[sections.length - 1];
    if (lastSection && lastSection.title === title) {
      lastSection.data.push(item);
    } else {
      sections.push({ title, data: [item] });
    }
  }

  return sections;
}

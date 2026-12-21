import { formatGeneratedAt, generatedOnLabel } from '../generatedAt';

describe('formatGeneratedAt', () => {
  it.each([
    [new Date(2026, 11, 22, 1, 48), '22 Dec 2026 | 01:48 AM'],
    [new Date(2026, 11, 22, 13, 5), '22 Dec 2026 | 01:05 PM'],
    [new Date(2026, 0, 5, 0, 0), '5 Jan 2026 | 12:00 AM'],
    [new Date(2026, 5, 30, 12, 0), '30 Jun 2026 | 12:00 PM'],
    [new Date(2026, 10, 1, 11, 59, 59), '1 Nov 2026 | 11:59 AM'],
    [new Date(2027, 1, 28, 23, 9), '28 Feb 2027 | 11:09 PM'],
  ])('formats %s as "%s" in local time', (date, expected) => {
    expect(formatGeneratedAt(date)).toBe(expected);
  });

  it('never rounds seconds up into the next minute', () => {
    expect(formatGeneratedAt(new Date(2026, 11, 22, 1, 48, 59, 999))).toBe('22 Dec 2026 | 01:48 AM');
  });
});

describe('generatedOnLabel', () => {
  it('reads exactly as the footer prints it', () => {
    expect(generatedOnLabel(new Date(2026, 11, 22, 1, 48))).toBe('Generated on: 22 Dec 2026 | 01:48 AM');
  });
});

import { addDaysIso, todayIsoDate } from '@/domain/invoice/formMapping';
import { computeInvoiceStatus } from '@/domain/invoice/status';
import { todayIsoDate as todayPaymentDate } from '@/domain/payment/formMapping';
import { summarizeDashboard } from '@/domain/dashboard/calculations';
import type { DashboardInvoiceEntry } from '@/domain/dashboard/types';

import { dateSectionLabel } from '../dateSections';
import { parseDateOrTimestamp, parseLocalIsoDate, todayLocalIso, toLocalIsoDate } from '../localDate';

/**
 * Both ends of the local day are used so the UTC-based bug fails in any
 * non-UTC zone: the late time crosses into tomorrow's UTC day west of
 * Greenwich, the early time falls in yesterday's UTC day east of it.
 */
const EARLY = new Date(2026, 10, 9, 0, 30);
const LATE = new Date(2026, 10, 9, 23, 30);

function entry(overrides: Partial<DashboardInvoiceEntry>): DashboardInvoiceEntry {
  return {
    invoiceId: 'i1',
    invoiceNumber: 'INV-1',
    customerName: 'Acme',
    issueDate: '2026-11-01',
    dueDate: null,
    currency: 'USD',
    grandTotal: 100,
    amountPaid: 0,
    createdAt: '2026-11-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('local calendar dates', () => {
  afterEach(() => jest.useRealTimers());

  it.each([EARLY, LATE])('uses the device calendar day at %s', (now) => {
    expect(toLocalIsoDate(now)).toBe('2026-11-09');
    expect(todayLocalIso(now)).toBe('2026-11-09');
  });

  it('reads the local date fields rather than UTC ones', () => {
    const date = new Date('2026-11-10T02:30:00.000Z');
    jest.spyOn(date, 'getFullYear').mockReturnValue(2026);
    jest.spyOn(date, 'getMonth').mockReturnValue(10);
    jest.spyOn(date, 'getDate').mockReturnValue(9);
    expect(toLocalIsoDate(date)).toBe('2026-11-09');
  });

  it('round-trips a calendar date through local parsing', () => {
    expect(toLocalIsoDate(parseLocalIsoDate('2026-11-09')!)).toBe('2026-11-09');
    expect(parseLocalIsoDate('not a date')).toBeNull();
  });

  it('reads a calendar date as local but keeps a timestamp’s instant', () => {
    expect(parseDateOrTimestamp('2026-11-09').getDate()).toBe(9);
    expect(parseDateOrTimestamp('2026-11-09T12:00:00.000Z').getTime()).toBe(Date.UTC(2026, 10, 9, 12));
    expect(Number.isNaN(parseDateOrTimestamp('garbage').getTime())).toBe(true);
  });

  it('adds days across a month end', () => {
    expect(addDaysIso('2026-11-29', 3)).toBe('2026-12-02');
  });

  describe.each([EARLY, LATE])('at %s', (now) => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(now);
    });

    it('defaults new invoices and payments to the local day', () => {
      expect(todayIsoDate()).toBe('2026-11-09');
      expect(todayPaymentDate()).toBe('2026-11-09');
    });

    it('does not mark an invoice due today as overdue', () => {
      expect(computeInvoiceStatus({ cancelledAt: null, grandTotal: 100, amountPaid: 0, dueDate: '2026-11-09' })).toBe('unpaid');
    });

    it('marks an invoice due yesterday as overdue', () => {
      expect(computeInvoiceStatus({ cancelledAt: null, grandTotal: 100, amountPaid: 0, dueDate: '2026-11-08' })).toBe('overdue');
    });

    it('does not count an invoice due today towards the dashboard overdue total', () => {
      const summary = summarizeDashboard([entry({ dueDate: '2026-11-09' })]);
      expect(summary).toMatchObject({ overdueCount: 0, totalOverdue: 0, pendingCount: 1 });
    });

    it('lists an invoice issued today as issued today on the dashboard', () => {
      const summary = summarizeDashboard([
        entry({ invoiceId: 'today', issueDate: '2026-11-09' }),
        entry({ invoiceId: 'older', issueDate: '2026-11-08' }),
      ]);
      expect(summary.recentInvoices.map((invoice) => invoice.invoiceId)).toEqual(['today']);
    });

    it('labels a calendar date issued today as Today in list sections', () => {
      expect(dateSectionLabel('2026-11-09', now)).toBe('Today');
      expect(dateSectionLabel('2026-11-08', now)).toBe('Yesterday');
    });
  });
});

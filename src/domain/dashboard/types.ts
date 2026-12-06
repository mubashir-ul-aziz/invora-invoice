import type { InvoiceStatus } from '@/domain/invoice/types';

/**
 * One invoice's numbers, as needed to compute every dashboard metric — never
 * a full `Invoice` (with its line items) or a customer's raw `Payment[]`.
 * `data/dashboard/DashboardRepository.ts` is deliberately narrower than
 * `InvoiceRepository`/`PaymentRepository` for exactly this reason: the
 * dashboard needs one row per invoice, not one row per line item or payment,
 * so it stays fast as the number of invoices grows — see
 * `SqliteDashboardRepository`'s doc comment for how that's achieved.
 */
export interface DashboardInvoiceEntry {
  invoiceId: string;
  invoiceNumber: string;
  /** Snapshot of the customer's name, same reasoning as `Invoice.customerName`. */
  customerName: string;
  /** ISO calendar date, `YYYY-MM-DD`. */
  issueDate: string;
  /** ISO calendar date, `YYYY-MM-DD`, or null = no due date set. */
  dueDate: string | null;
  /** ISO timestamp — the tiebreaker `recentInvoices` uses for same-day invoices, mirroring `domain/invoice/filtering.ts`'s `sortInvoices`. */
  createdAt: string;
  /** Set when the invoice was cancelled — it then counts toward no total (see `summarizeDashboard`). */
  cancelledAt?: string | null;
  /** The invoice's own currency code (`Invoice.currency`), so its row shows its amounts in that currency. */
  currency?: string | null;
  /** This invoice's own grand total — already summed once via `domain/invoice/calculations.ts`, never recomputed here. */
  grandTotal: number;
  /** This invoice's own total paid — already summed once via `domain/payment/calculations.ts`, never recomputed here. */
  amountPaid: number;
}

/** One row in the dashboard's "Recent invoices" list — display-ready, already carrying its derived status. */
export interface DashboardRecentInvoice {
  invoiceId: string;
  invoiceNumber: string;
  customerName: string;
  issueDate: string;
  /** ISO calendar date, `YYYY-MM-DD`, or null — carried through from `DashboardInvoiceEntry.dueDate` for the Dashboard screen's due-date display. */
  dueDate: string | null;
  currency?: string | null;
  grandTotal: number;
  amountPaid: number;
  status: InvoiceStatus;
}

/**
 * Every number the Dashboard screen shows. Per `MVP_BUILD_PLAN.md`'s Phase 8
 * scope, deliberately just these five figures plus a short recent-invoices
 * list — no charts, no trends, no accounting analytics.
 */
export interface DashboardSummary {
  /** Sum of every invoice's grand total — every invoice ever issued, not just unpaid ones. */
  totalSales: number;
  /** Sum of every invoice's amount paid (real `Payment` rows — see `domain/payment/calculations.ts`). */
  totalPaid: number;
  /** Sum of every invoice's remaining balance, each floored at 0 — never a raw `totalSales - totalPaid` (see the doc comment on `summarizeDashboard`). */
  totalOutstanding: number;
  /** Sum of the remaining balance of invoices whose computed status is `'overdue'` only. */
  totalOverdue: number;
  /** Count of every invoice, regardless of status. */
  invoiceCount: number;
  /** Count of invoices whose computed status is `'paid'`. */
  paidCount: number;
  /** Count of invoices whose computed status is `'unpaid'` or `'partial'` — not yet fully paid, and not overdue. */
  pendingCount: number;
  /** Count of invoices whose computed status is `'overdue'`. */
  overdueCount: number;
  /** Count of invoices whose computed status is `'free'` (total 0 or below — nothing to pay, M-12). */
  freeCount: number;
  /** Active invoices in a currency other than the business's, left out of the money totals (see `summarizeDashboard`'s `currency` option). */
  otherCurrencyCount: number;
  /**
   * Every invoice issued today, newest-created-first, uncapped — see the doc
   * comment on `summarizeDashboard`. Falls back to the most recent invoices
   * from prior days (capped at `DEFAULT_RECENT_INVOICES_LIMIT`) only when
   * nothing has been issued today.
   */
  recentInvoices: DashboardRecentInvoice[];
}

/** How many rows `recentInvoices` falls back to showing when nothing's been issued today — a short glanceable list, not a paginated history (that's Invoice List/Payment History's job). */
export const DEFAULT_RECENT_INVOICES_LIMIT = 5;

export const EMPTY_DASHBOARD_SUMMARY: DashboardSummary = {
  totalSales: 0,
  totalPaid: 0,
  totalOutstanding: 0,
  totalOverdue: 0,
  invoiceCount: 0,
  paidCount: 0,
  pendingCount: 0,
  freeCount: 0,
  overdueCount: 0,
  otherCurrencyCount: 0,
  recentInvoices: [],
};

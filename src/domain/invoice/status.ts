import { todayLocalIso } from '@/domain/shared/localDate';
import type { InvoiceStatus } from './types';

export interface InvoiceStatusInput {
  grandTotal: number;
  /** Sum of every payment recorded against this invoice — 0 until Phase 7 (Payments) exists; see `data/paymentTotals/`. */
  amountPaid: number;
  /** ISO calendar date, `YYYY-MM-DD`, or null = no due date set. */
  dueDate: string | null;
  /**
   * The invoice's `cancelledAt`. Required (pass `null` for an active
   * invoice) so no caller can forget it: a cancelled invoice is always
   * "cancelled", whatever its balance or due date.
   */
  cancelledAt: string | null | undefined;
  /** Injectable for tests; defaults to today (local ISO date). */
  today?: string;
}

/**
 * Derives paid/partial/unpaid/overdue exactly once, from an invoice's total,
 * due date, and amount paid — never a stored column (see the doc comment on
 * `Invoice` in `types.ts` and `MVP_BUILD_PLAN.md` §6.3/§6.5). A fully-paid
 * invoice is "paid" even past its due date; a partially- or un-paid invoice
 * past its due date is "overdue" rather than "partial"/"unpaid", since
 * overdue is the more actionable state to surface.
 */
export function computeInvoiceStatus(input: InvoiceStatusInput): InvoiceStatus {
  if (input.cancelledAt) {
    return 'cancelled';
  }
  // Nothing to pay (a 0.00 or 100%-discount invoice): "Free" — never overdue, paid or partial, and it takes no
  // payments (M-12).
  if (isFreeTotal(input.grandTotal)) {
    return 'free';
  }
  const today = input.today ?? todayLocalIso();
  const amountPaid = Math.max(0, input.amountPaid);

  if (input.grandTotal > 0 && amountPaid >= input.grandTotal) {
    return 'paid';
  }
  if (input.dueDate && input.dueDate < today) {
    return 'overdue';
  }
  if (amountPaid > 0) {
    return 'partial';
  }
  return 'unpaid';
}

/** Whether an invoice's grand total leaves nothing to pay (0 or below) — such an invoice is "Free" (M-12). */
export function isFreeTotal(grandTotal: number): boolean {
  return !(grandTotal > 0);
}

export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  unpaid: 'Unpaid',
  partial: 'Partial',
  paid: 'Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
  free: 'Free',
};

/** Whether an invoice is cancelled/voided — see `Invoice.cancelledAt`. */
export function isInvoiceCancelled(invoice: { cancelledAt?: string | null }): boolean {
  return !!invoice.cancelledAt;
}

export const INVOICE_STATUS_OPTIONS: { value: InvoiceStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unpaid', label: 'Unpaid' },
  { value: 'partial', label: 'Partial' },
  { value: 'paid', label: 'Paid' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'free', label: 'Free' },
  { value: 'cancelled', label: 'Cancelled' },
];

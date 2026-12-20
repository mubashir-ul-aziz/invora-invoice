/**
 * The **only** place payment-total arithmetic is implemented — per
 * `MVP_BUILD_PLAN.md`'s explicit "Implement centralized payment calculation
 * logic. Do not duplicate this calculation across screens." No screen sums
 * a list of payments itself; everything (Invoice Detail's payment summary,
 * Payment History rows, `PaymentTotalsRepository`, `CustomerActivityRepository`)
 * calls into this module instead.
 *
 * Mirrors `domain/invoice/calculations.ts`'s `sumInvoiceTotals`: it never
 * re-derives anything, only sums numbers it's handed.
 *
 * Money is counted in whole cents (integers), exactly as `sumInvoiceTotals`
 * adds up invoice lines (`amountToCents`/`centsToAmount`), so a payment
 * total, a remaining balance and an invoice total can never disagree by a
 * floating-point cent. A non-finite amount (never stored; only a half-typed
 * form value) keeps the plain floating-point result, so callers can still
 * recognise it as invalid.
 */

import { amountToCents, centsToAmount } from '@/domain/shared/exactDecimal';

/** An amount as whole cents, or null when it isn't a finite number. */
function toCents(amount: number): bigint | null {
  return Number.isFinite(amount) ? amountToCents(amount) : null;
}

/** `max(0, a - b)`, in whole cents. */
function nonNegativeDifference(a: number, b: number): number {
  const aCents = toCents(a);
  const bCents = toCents(b);
  if (aCents == null || bCents == null) {
    return Math.max(0, a - b);
  }
  return centsToAmount(aCents > bCents ? aCents - bCents : 0n);
}

/**
 * Adds money amounts in whole cents — for the Dashboard and Customer balances, which add up invoice totals,
 * payments and remaining balances across invoices the same way `sumPayments` adds one invoice's payments.
 */
export function sumAmounts(amounts: number[]): number {
  let cents = 0n;
  for (const value of amounts) {
    const amount = toCents(value);
    if (amount == null) {
      return amounts.reduce((total, a) => total + a, 0);
    }
    cents += amount;
  }
  return centsToAmount(cents);
}

/** Sums any list of payments' `amount` — the one place "how much has been paid" is added up. */
export function sumPayments(payments: { amount: number }[]): number {
  return sumAmounts(payments.map((payment) => payment.amount));
}

/**
 * `grandTotal - amountPaid`, floored at 0 — per the worked example in
 * `MVP_BUILD_PLAN.md` §6.3 (Invoice $1,000, payments $300 + $200 ⇒ remaining
 * $500). Floored, not negative, because an invoice can never owe less than
 * nothing — see `overpaidAmount` for the other half of that story.
 */
export function remainingBalance(grandTotal: number, amountPaid: number): number {
  return nonNegativeDifference(grandTotal, amountPaid);
}

/**
 * The portion of `amountPaid` that exceeds `grandTotal` — 0 for every normal
 * (partial/fully paid) invoice. Recording a payment that pushes the total
 * paid past the invoice's grand total is allowed, not blocked (see
 * `domain/payment/validation.ts`): this is how that overpayment is surfaced
 * to the business owner instead of silently showing a nonsensical negative
 * "remaining" balance.
 */
export function overpaidAmount(grandTotal: number, amountPaid: number): number {
  return nonNegativeDifference(amountPaid, grandTotal);
}

/**
 * The most an existing payment can be edited to: the invoice's grand total
 * minus every *other* payment, floored at 0. The edited amount replaces its
 * own current contribution rather than adding to it, so for a normal invoice
 * this equals `remaining + currentAmount` — but computed from the totals in
 * whole cents so float drift such as `0.1 + 0.2` can't produce a cap of
 * `0.30000000000000004`, and an already-overpaid invoice isn't over-credited
 * by the floored `remaining`.
 */
export function editablePaymentCap(summary: InvoicePaymentSummary, currentAmount: number): number {
  const paid = toCents(summary.amountPaid);
  const current = toCents(currentAmount);
  const otherPayments = paid == null || current == null ? summary.amountPaid - currentAmount : centsToAmount(paid - current);
  return remainingBalance(summary.grandTotal, otherPayments);
}

export interface InvoicePaymentSummary {
  grandTotal: number;
  amountPaid: number;
  remaining: number;
  overpaid: number;
}

/** Convenience: every number Invoice Detail's payment summary section needs, computed once. */
export function summarizeInvoicePayments(grandTotal: number, payments: { amount: number }[]): InvoicePaymentSummary {
  const amountPaid = sumPayments(payments);
  return {
    grandTotal,
    amountPaid,
    remaining: remainingBalance(grandTotal, amountPaid),
    overpaid: overpaidAmount(grandTotal, amountPaid),
  };
}

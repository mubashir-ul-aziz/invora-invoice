/**
 * Thrown when changing a cancelled invoice — editing its details/lines, or
 * recording a new payment against it. A cancelled invoice is kept exactly as
 * issued (number, lines, payment history); it can still be viewed, shared,
 * duplicated or deleted.
 */
export class InvoiceCancelledError extends Error {
  constructor(message = "This invoice is cancelled, so it can't be changed.") {
    super(message);
    this.name = 'InvoiceCancelledError';
  }
}

/**
 * Thrown when deleting an invoice that has recorded payments (M-10). Deleting it would also delete those
 * payments, so it's refused — cancel the invoice instead to keep it and its payment history.
 */
export class InvoiceHasPaymentsError extends Error {
  constructor(
    message = "This invoice has recorded payments, so it can't be deleted. Cancel it instead to keep it and its payments in your records.",
  ) {
    super(message);
    this.name = 'InvoiceHasPaymentsError';
  }
}

/**
 * Thrown when an edit would bring an invoice's grand total below what has already been paid on it (M-15) — that
 * would leave a negative balance and a wrong status. Nothing is saved.
 */
export class InvoiceTotalBelowPaidError extends Error {
  constructor(readonly amountPaid: number) {
    super("The new total is less than what's already been paid on this invoice.");
    this.name = 'InvoiceTotalBelowPaidError';
  }
}

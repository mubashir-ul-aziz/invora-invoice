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

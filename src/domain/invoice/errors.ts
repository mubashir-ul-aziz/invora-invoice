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

/**
 * Thrown when deleting a customer who still has invoices or payments. Those
 * records reference the customer, and invoice history must stay complete, so
 * the deletion can never succeed — the UI explains that instead of offering
 * a retry (BUG-07).
 */
export class CustomerHasBillingHistoryError extends Error {
  constructor(customerId: string) {
    super(`Customer ${customerId} has invoices or payments and cannot be deleted.`);
    this.name = 'CustomerHasBillingHistoryError';
  }
}

/** The one user-facing wording, shared by every screen that can delete a customer. */
export function customerHasBillingHistoryMessage(customerName: string): string {
  return `"${customerName}" has invoices or payments, so it's kept to preserve your billing history. Customers can only be deleted before they're invoiced.`;
}

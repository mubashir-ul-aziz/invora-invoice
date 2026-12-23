import type { PaymentMethod, PaymentMethodInput } from '@/domain/paymentMethod/types';

/** Thrown when a payment method is added before the business details exist (each method belongs to the business). */
export class BusinessNotSetUpError extends Error {
  constructor() {
    super('Save your business details before adding a payment method.');
    this.name = 'BusinessNotSetUpError';
  }
}

/**
 * The only door the state layer uses to reach the `payment_method` table. Each method belongs to the one business
 * row. Saving a method as the default clears the default flag on every other method in the same write, so there is
 * never more than one default.
 */
export interface PaymentMethodRepository {
  /** Every saved method, in the owner's order. */
  list(): Promise<PaymentMethod[]>;
  /** Adds a method at the end of the list. Rejects with `BusinessNotSetUpError` if the business isn't saved yet. */
  create(input: PaymentMethodInput): Promise<PaymentMethod>;
  update(id: string, input: PaymentMethodInput): Promise<PaymentMethod>;
  /** Removes a method. Invoices that already show it keep their frozen copy. */
  delete(id: string): Promise<void>;
  /** Saves a new order: `orderedIds` lists every method id, first to last. Unknown ids are ignored. */
  reorder(orderedIds: string[]): Promise<PaymentMethod[]>;
}

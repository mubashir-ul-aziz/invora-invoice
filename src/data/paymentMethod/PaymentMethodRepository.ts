import { MAX_ACTIVE_PAYMENT_METHODS, type PaymentMethod, type PaymentMethodInput } from '@/domain/paymentMethod/types';

/** Thrown when a payment method is added before the business details exist (each method belongs to the business). */
export class BusinessNotSetUpError extends Error {
  constructor() {
    super('Save your business details before adding a payment method.');
    this.name = 'BusinessNotSetUpError';
  }
}

/** Thrown when a save would make one more method active than new invoices can show. Nothing is written. */
export class ActivePaymentMethodLimitError extends Error {
  constructor() {
    super(`Only ${MAX_ACTIVE_PAYMENT_METHODS} payment methods can be active. Turn one off first.`);
    this.name = 'ActivePaymentMethodLimitError';
  }
}

/**
 * The only door the state layer uses to reach the `payment_method` table. Each method belongs to the one business
 * row. Up to `MAX_ACTIVE_PAYMENT_METHODS` can be active (`isDefault`); making another one active rejects with
 * `ActivePaymentMethodLimitError`. A method hidden from invoices is always saved and read as not active.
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

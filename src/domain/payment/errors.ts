import { truncateToFixed } from '@/domain/shared/numberDisplay';

/**
 * Thrown when recording or editing a payment would take an invoice's total
 * paid above its grand total (BUG-16) — enforced by the payment repository,
 * not just the form, so a stale screen can never write an overpayment.
 * `available` is the most this payment could have been (0 when the invoice
 * is already fully paid).
 */
export class PaymentExceedsBalanceError extends Error {
  readonly available: number;

  constructor(available: number) {
    super(
      available <= 0
        ? 'This invoice is already fully paid.'
        : `This payment would exceed the remaining balance (${truncateToFixed(available)}).`,
    );
    this.name = 'PaymentExceedsBalanceError';
    this.available = available;
  }
}

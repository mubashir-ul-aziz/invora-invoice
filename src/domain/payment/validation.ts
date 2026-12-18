import { z } from 'zod';

import { todayLocalIso } from '@/domain/shared/localDate';
import { truncateToFixed } from '@/domain/shared/numberDisplay';

import {
  decimalLimitMessage,
  MONEY_LIMIT,
  normalizeDecimalText,
  THOUSANDS_SEPARATOR_MESSAGE,
  usesThousandsSeparator,
} from '@/domain/shared/numericLimits';

/**
 * Zod schema for the Record/Edit Payment form. `amount` must be a positive
 * number — a zero or negative payment isn't a real payment. The invoice's
 * remaining balance is enforced separately by `paymentFormSchemaWithMinDate`'s
 * optional `maxAmount` — see that function's doc comment.
 */

const optionalTrimmed = () =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

/** Rejects both malformed strings and calendar-invalid dates (e.g. `2026-02-30`) — mirrors `domain/invoice/validation.ts`. */
function isValidCalendarDate(value: string): boolean {
  if (!isoDatePattern.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const paymentFormSchema = z.object({
  amount: z
    .string()
    .trim()
    // "12,50" → "12.50" (M-09); a thousands separator ("1,000") gets its own message.
    .transform(normalizeDecimalText)
    .refine((value) => !usesThousandsSeparator(value), { message: THOUSANDS_SEPARATOR_MESSAGE, abort: true })
    .refine((value) => /^\d+(\.\d+)?$/.test(value) && Number(value) > 0, {
      message: 'Enter an amount greater than 0.',
    })
    // Cents only, and within the app's money limit — rejected, never rounded or clamped (BUG-06).
    .superRefine((value, ctx) => {
      const message = decimalLimitMessage(value, MONEY_LIMIT, 'Amount');
      if (message) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }
    })
    .transform((value) => Number(value)),
  paymentDate: z
    .string()
    .trim()
    .refine(isValidCalendarDate, { message: 'Enter a valid date (YYYY-MM-DD).', abort: true })
    // A payment has already happened, so it can't be dated after today (M-14).
    .refine((value) => value <= todayLocalIso(), { message: "Payment date can't be in the future." }),
  method: z.enum(['cash', 'bank_transfer', 'card', 'paypal', 'other']),
  reference: optionalTrimmed(),
  notes: optionalTrimmed(),
});

export type PaymentFormValues = z.input<typeof paymentFormSchema>;
export type PaymentFormOutput = z.output<typeof paymentFormSchema>;

/** The one wording for "too much" — used by the schema below and by the amount field's live check, so both say the same thing. */
export function amountExceedsBalanceMessage(maxAmount: number): string {
  return `Amount can't exceed the remaining balance (${truncateToFixed(maxAmount)}).`;
}

/**
 * Whether the raw amount text is a well-formed number above `maxAmount`.
 * Malformed/empty text returns `false` — that's the base schema's job to
 * report, not this check's. Never alters the text: the field keeps exactly
 * what was typed or pasted (BUG-03).
 */
export function amountTextExceedsBalance(text: string, maxAmount: number | null | undefined): boolean {
  if (maxAmount == null) {
    return false;
  }
  const normalized = normalizeDecimalText(text);
  return /^\d+(\.\d+)?$/.test(normalized) && Number(normalized) > maxAmount;
}

/**
 * `paymentFormSchema` plus "payment date can't be before the invoice's own
 * issue date" — a payment can never predate the invoice it's for (e.g. an
 * invoice issued 2026-09-11 can't record a payment dated 2026-09-10) — and
 * optionally "amount can't exceed `maxAmount`" (the invoice's remaining
 * balance — see `RecordPaymentScreen`, which passes `summary.remaining`, and
 * `EditPaymentScreen`, which passes `editablePaymentCap(summary, payment.amount)`
 * since the edited amount replaces, rather than adds to, its own current
 * contribution to `amountPaid`). Layered on as a separate schema (rather than
 * baked into `paymentFormSchema` itself) since both bounds are only known
 * once the invoice has loaded — see `RecordPaymentScreen`/`EditPaymentScreen`,
 * which build this once the invoice's data is available and mount the form
 * from that point on. `minDate`/`maxAmount` of `null`/`undefined` (invoice not
 * loaded yet) applies no extra bound.
 */
export function paymentFormSchemaWithMinDate(minDate: string | null, maxAmount?: number | null) {
  return paymentFormSchema
    .refine((data) => !minDate || data.paymentDate >= minDate, {
      message: `Payment date can't be before the invoice date${minDate ? ` (${minDate})` : ''}.`,
      path: ['paymentDate'],
    })
    .refine((data) => maxAmount == null || data.amount <= maxAmount, {
      message: maxAmount == null ? 'Amount exceeds the remaining balance.' : amountExceedsBalanceMessage(maxAmount),
      path: ['amount'],
    });
}

import { z } from 'zod';

import { EMPTY_PAYMENT_METHOD_INPUT, PAYMENT_METHOD_LIMITS, withoutHiddenActive, type PaymentMethod, type PaymentMethodInput } from './types';

const L = PAYMENT_METHOD_LIMITS;

/** Trimmed text; empty = not set (null). Only the length is limited: never reformatted. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep the ${label} to ${max} characters or fewer.`)
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

/** An http(s) link with no spaces. */
export function isValidPaymentLink(value: string): boolean {
  return /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(value.trim());
}

/** Loose "looks like an email" check, used only to warn about a PayPal email, never to block saving. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export const paymentMethodFormSchema = z
  .object({
    type: z.enum(['bank', 'wallet', 'paypal', 'link', 'other']),
    providerName: z
      .string()
      .trim()
      .min(1, 'Provider name is required.')
      .max(L.providerName, `Keep the provider name to ${L.providerName} characters or fewer.`),
    accountHolder: optionalText(L.accountHolder, 'account holder name'),
    accountId: optionalText(L.accountId, 'account ID'),
    extraDetails: optionalText(L.extraDetails, 'extra details'),
    paymentLink: optionalText(L.paymentLink, 'payment link').refine((value) => value === null || isValidPaymentLink(value), {
      message: 'Enter a full link starting with http:// or https://',
    }),
    instructions: optionalText(L.instructions, 'instructions'),
    showOnInvoice: z.boolean(),
    isDefault: z.boolean(),
  })
  .refine((values) => values.accountId !== null || values.paymentLink !== null, {
    path: ['accountId'],
    message: 'Enter the account ID, or a payment link below.',
  });

export type PaymentMethodFormValues = z.input<typeof paymentMethodFormSchema>;
export type PaymentMethodFormOutput = z.output<typeof paymentMethodFormSchema>;

/** A saved method (or nothing, for "Add") → the form's starting values. */
export function paymentMethodToFormDefaults(method: PaymentMethod | null): PaymentMethodFormValues {
  const source: PaymentMethodInput = method ?? EMPTY_PAYMENT_METHOD_INPUT;
  return {
    type: source.type,
    providerName: source.providerName,
    accountHolder: source.accountHolder ?? '',
    accountId: source.accountId ?? '',
    extraDetails: source.extraDetails ?? '',
    paymentLink: source.paymentLink ?? '',
    instructions: source.instructions ?? '',
    showOnInvoice: source.showOnInvoice,
    isDefault: source.isDefault,
  };
}

export function paymentMethodFormToInput(values: PaymentMethodFormOutput): PaymentMethodInput {
  return withoutHiddenActive({ ...values });
}

import { z } from 'zod';

import { currencyCodeField } from '@/domain/business/currencies';
import { isValidPhone, isValidUrl, normalizeUrl } from '@/domain/businessCard/validation';
import { normalizeDecimalText, percentTextMessage } from '@/domain/shared/numericLimits';

import { SIGNATORY_TEXT_MAX_LENGTH } from './signature';

/**
 * Phone/URL normalization and validation are shared with the Digital
 * Business Card form (`domain/businessCard/validation.ts`) rather than
 * redefined here — same rules, one implementation.
 */
const optionalTrimmed = () =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

const phoneField = optionalTrimmed().refine(
  (value) => value === null || isValidPhone(value),
  { message: 'Enter a valid phone number (7–15 digits).' },
);

const urlField = (label: string) =>
  optionalTrimmed()
    .refine((value) => value === null || isValidUrl(value), {
      message: `Enter a valid ${label} URL.`,
    })
    .transform((value) => (value === null ? null : normalizeUrl(value)));

const currencyField = currencyCodeField();

/**
 * Exported (not just used below) so `domain/business/combinedForm.ts` can
 * extend the Digital Business Card's field set with these two invoice-only
 * fields, for the single merged Business form — same "one implementation"
 * reasoning as the phone/URL helpers this file imports.
 */
export const invoicePrefixField = z
  .string()
  .trim()
  .max(12, 'Keep the prefix short (max 12 characters).')
  .transform((value) => value || 'INV-');

/** Free text (formats differ by country: plain digits, IBAN, ...); only the length is limited. Empty = not set. */
export const bankAccountNumberField = optionalTrimmed().refine(
  (value) => value === null || value.length <= 35,
  { message: 'Keep the bank account number to 35 characters or fewer.' },
);

/** A signature/stamp image uri (file or `data:`), set by the pickers rather than typed. Empty = not set. */
export const brandImageUriField = optionalTrimmed();

/** Name or title printed under the signature line. Empty = not set. */
export const signatoryTextField = (label: string) =>
  optionalTrimmed().refine((value) => value === null || value.length <= SIGNATORY_TEXT_MAX_LENGTH, {
    message: `Keep the ${label} to ${SIGNATORY_TEXT_MAX_LENGTH} characters or fewer.`,
  });

export const nextInvoiceNumberField = z.coerce
  .number({ message: 'Enter a whole number.' })
  .int('Must be a whole number.')
  .min(1, 'Must be 1 or more.');

export const businessProfileFormSchema = z.object({
  businessName: z
    .string()
    .trim()
    .min(1, 'Business name is required.')
    .max(120, 'Business name is too long.'),
  logoUri: optionalTrimmed(),
  address: optionalTrimmed(),
  phone: phoneField,
  email: optionalTrimmed().refine(
    (value) => value === null || z.string().email().safeParse(value).success,
    { message: 'Enter a valid email address.' },
  ),
  website: urlField('website'),
  currency: currencyField,
  taxId: optionalTrimmed(),
  invoicePrefix: invoicePrefixField,
});

export type BusinessProfileFormValues = z.input<typeof businessProfileFormSchema>;
export type BusinessProfileFormOutput = z.output<typeof businessProfileFormSchema>;

export const invoiceSettingsFormSchema = z.object({
  invoicePrefix: invoicePrefixField,
  currency: currencyField,
  defaultTaxRate: z
    .string()
    .trim()
    .optional()
    .nullable()
    // "7,5" → "7.5"; at most 2 decimal places (M-09).
    .transform((value) => (value ? normalizeDecimalText(value) : null))
    .superRefine((value, ctx) => {
      const message = value === null ? null : percentTextMessage(value, 'Enter a tax rate between 0 and 100.');
      if (message) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }
    })
    .transform((value) => (value === null ? null : Number(value))),
  defaultPaymentTermsDays: z.number().int().min(0).nullable(),
  defaultInvoiceTemplate: z.enum(['classic', 'modern', 'compact']),
  /** M-23 — null = Automatic. Optional so callers that don't show it keep the stored choice. */
  pdfPageSize: z.enum(['a4', 'letter']).nullable().optional(),
  invoiceType: z.enum(['general', 'quantity', 'weight', 'length', 'area', 'volume', 'time', 'service', 'custom']),
});

export type InvoiceSettingsFormValues = z.input<typeof invoiceSettingsFormSchema>;
export type InvoiceSettingsFormOutput = z.output<typeof invoiceSettingsFormSchema>;

/**
 * Whether a saved business profile is complete enough to issue an invoice
 * from: it exists and its business name passes the same rule the Business
 * form enforces. Used to require business setup before the first invoice.
 */
export function hasValidBusinessProfile(profile: { businessName: string } | null | undefined): boolean {
  return profile != null && businessProfileFormSchema.shape.businessName.safeParse(profile.businessName).success;
}

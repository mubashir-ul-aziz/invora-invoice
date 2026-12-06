import { z } from 'zod';

import {
  decimalLimitMessage,
  malformedDecimalMessage,
  MEASURE_LIMIT,
  normalizeDecimalText,
  percentTextMessage,
  PRICE_LIMIT,
  type DecimalLimit,
} from '@/domain/shared/numericLimits';

const optionalTrimmed = () =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

const capitalize = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

/** Out-of-range input is rejected with a message, never clamped — see `domain/shared/numericLimits.ts` (BUG-06). */
const withinLimit = (limit: DecimalLimit, label: string) => (value: string | null, ctx: z.RefinementCtx) => {
  const message = value === null ? null : decimalLimitMessage(value, limit, capitalize(label));
  if (message) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message });
  }
};

const wellFormed = (label: string) => (value: string | null, ctx: z.RefinementCtx) => {
  const message = value === null ? null : malformedDecimalMessage(value, `Enter a valid ${label}.`);
  if (message) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, fatal: true });
  }
};

const requiredDecimalField = (label: string, limit: DecimalLimit) =>
  z
    .string()
    .trim()
    // "12,50" → "12.50" (M-09); a thousands separator ("1,000") gets its own message.
    .transform(normalizeDecimalText)
    .superRefine(wellFormed(label))
    .superRefine(withinLimit(limit, label))
    .transform((value) => Number(value));

const optionalDecimalField = (label: string, limit: DecimalLimit) =>
  optionalTrimmed()
    .transform((value) => (value === null ? null : normalizeDecimalText(value)))
    .superRefine(wellFormed(label))
    .superRefine(withinLimit(limit, label))
    .transform((value) => (value === null ? null : Number(value)));

const optionalPercentField = optionalTrimmed()
  .transform((value) => (value === null ? null : normalizeDecimalText(value)))
  .superRefine((value, ctx) => {
    const message = value === null ? null : percentTextMessage(value, 'Enter a tax rate between 0 and 100.');
    if (message) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    }
  })
  .transform((value) => (value === null ? null : Number(value)));

const PRICING_METHOD_IDS = [
  'general',
  'quantity',
  'weight',
  'length',
  'area',
  'volume',
  'time',
  'service',
  'custom',
] as const;

const baseItemFormSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required.').max(160, 'Item name is too long.'),
  description: optionalTrimmed(),
  sku: optionalTrimmed(),
  unit: optionalTrimmed(),
  /** Absent reads as `'unit'`, so forms/tests that predate the toggle validate as before. */
  priceMode: z
    .enum(['unit', 'total'])
    .optional()
    .transform((value) => value ?? 'unit'),
  // Per-unit price or whole-item price, depending on `priceMode` — the label changes, the rule doesn't.
  defaultPrice: requiredDecimalField('price', PRICE_LIMIT),
  taxRate: optionalPercentField,
  /** Tax-exempt (M-22), separate from an empty rate ("not set"). Absent reads as not exempt. */
  taxExempt: z
    .boolean()
    .optional()
    .transform((value) => value ?? false),
  weight: optionalDecimalField('weight', MEASURE_LIMIT),
  weightUnit: optionalTrimmed(),
  length: optionalDecimalField('length', MEASURE_LIMIT),
  width: optionalDecimalField('width', MEASURE_LIMIT),
  height: optionalDecimalField('height', MEASURE_LIMIT),
  lengthUnit: optionalTrimmed(),
  invoiceTypeId: z.enum(PRICING_METHOD_IDS),
});

/**
 * Per-Pricing-Method requirements (§20 of the brief: "every pricing method
 * must have proper validation" — weight > 0 for WEIGHT, length/width > 0 for
 * AREA, etc.). Layered onto the shared base schema with `superRefine` rather
 * than a separate schema per method, so the ~90% every method has in common
 * (name/price/tax/discount) is never duplicated.
 */
export const itemFormSchema = baseItemFormSchema.superRefine((values, ctx) => {
  const positive = (value: number | null, field: keyof typeof values, message: string) => {
    if (value === null || value <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
    }
  };
  switch (values.invoiceTypeId) {
    case 'weight':
      positive(values.weight, 'weight', 'Enter a weight greater than 0.');
      break;
    case 'length':
      positive(values.length, 'length', 'Enter a length greater than 0.');
      break;
    case 'area':
      positive(values.length, 'length', 'Enter a length greater than 0.');
      positive(values.width, 'width', 'Enter a width greater than 0.');
      break;
    case 'volume':
      positive(values.length, 'length', 'Enter a length greater than 0.');
      positive(values.width, 'width', 'Enter a width greater than 0.');
      positive(values.height, 'height', 'Enter a height greater than 0.');
      break;
    default:
      break;
  }
});

export type ItemFormValues = z.input<typeof itemFormSchema>;
export type ItemFormOutput = z.output<typeof itemFormSchema>;

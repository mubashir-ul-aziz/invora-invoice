import { z } from 'zod';

import { calculatedMeasurementText, usesSeparateTotalMeasurement } from '@/domain/invoiceType/calculators';
import { getInvoiceTypeDefinition, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveInvoiceFieldConfig, type InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { decimalFromNumber } from '@/domain/shared/exactDecimal';
import {
  DECIMAL_PLACES_MESSAGE,
  decimalLimitMessage,
  formatLimit,
  isMoneyWithinLimit,
  isValidDecimalText,
  malformedDecimalMessage,
  MAX_CALCULATED_QUANTITY,
  MEASURE_LIMIT,
  MONEY_LIMIT,
  normalizeDecimalText,
  percentTextMessage,
  PRICE_LIMIT,
  type DecimalLimit,
} from '@/domain/shared/numericLimits';

import { calculateLineTotal } from './calculations';

/**
 * Zod schemas for the two forms in the invoice-creation flow: one invoice
 * line (dynamic fields, but validated with one static schema covering every
 * possible field — the resolved `InvoiceFieldConfig` controls which fields
 * are actually *rendered*, exactly like `domain/item/validation.ts`'s
 * `itemFormSchema` does for weight/length/width/height) and the
 * date/notes/terms step on Invoice Review.
 */

const optionalTrimmed = () =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((value) => (value ? value : null));

const WELL_FORMED_DECIMAL = /^\d+(\.\d+)?$/;
const NEGATIVE_DECIMAL = /^-\s*\d+(\.\d+)?$/;

/**
 * A well-formed decimal within `limit` (see `domain/shared/numericLimits.ts`) — out-of-range input is rejected with a
 * message, never clamped (BUG-06). Exactly one message per problem: a negative number says so, anything else
 * malformed (`1..5`, `abc`, `1,000`) is "Enter a valid …", and only well-formed text is checked against the limit.
 */
const optionalDecimalField = (label: string, limit: DecimalLimit) => {
  const capitalized = label.charAt(0).toUpperCase() + label.slice(1);
  return optionalTrimmed()
    // "12,50" → "12.50" (M-09); a thousands separator ("1,000") is left as typed and rejected below.
    .transform((value) => (value === null ? null : normalizeDecimalText(value)))
    .superRefine((value, ctx) => {
      if (value === null) {
        return;
      }
      if (!WELL_FORMED_DECIMAL.test(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: NEGATIVE_DECIMAL.test(value)
            ? `${capitalized} can't be negative.`
            : (malformedDecimalMessage(value, `Enter a valid ${label}.`) ?? `Enter a valid ${label}.`),
        });
        return;
      }
      const message = decimalLimitMessage(value, limit, capitalized);
      if (message) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message });
      }
    })
    .transform((value) => (value === null ? null : Number(value)));
};

/**
 * Whether every numeric field reached its parsed form (a finite number, or null for blank). A field that failed its
 * own validation is left as its raw text (Zod skips that field's transform), and its error is already reported —
 * so line-level rules must not read it: `Number('abc')` is NaN and a `-5` quantity gives a negative total, which
 * used to surface as a second, wrong "This line's total can't be more than …" error (QA BUG-02).
 */
const NUMERIC_LINE_FIELDS = [
  'quantity',
  'weight',
  'length',
  'width',
  'height',
  'totalMeasurement',
  'unitPrice',
  'totalPrice',
  'discountPercent',
  'taxPercent',
] as const;

function allNumericFieldsParsed(values: Record<(typeof NUMERIC_LINE_FIELDS)[number], unknown>): boolean {
  return NUMERIC_LINE_FIELDS.every((key) => {
    const value = values[key];
    return value === null || (typeof value === 'number' && Number.isFinite(value));
  });
}

const optionalPercentField = optionalTrimmed()
  .transform((value) => (value === null ? null : normalizeDecimalText(value)))
  .superRefine((value, ctx) => {
    const message = value === null ? null : percentTextMessage(value, 'Enter a percentage between 0 and 100.');
    if (message) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message });
    }
  })
  .transform((value) => (value === null ? null : Number(value)));

/**
 * `quantityLabel` names the `quantity` field in its messages — Time lines
 * label it "Duration" (see `fieldLabelOverrides`), so their errors must too.
 */
const buildBaseInvoiceLineFormSchema = (quantityLabel: string, totalMeasurementLabel = 'total measurement') =>
  z.object({
    itemName: z.string().trim().min(1, 'Item name is required.').max(160, 'Item name is too long.'),
    description: optionalTrimmed(),
    sku: optionalTrimmed(),
    quantity: optionalDecimalField(quantityLabel, MEASURE_LIMIT),
    unit: optionalTrimmed(),
    weight: optionalDecimalField('weight', MEASURE_LIMIT),
    weightUnit: optionalTrimmed(),
    length: optionalDecimalField('length', MEASURE_LIMIT),
    width: optionalDecimalField('width', MEASURE_LIMIT),
    height: optionalDecimalField('height', MEASURE_LIMIT),
    lengthUnit: optionalTrimmed(),
    timeUnit: optionalTrimmed(),
    /** Absent/blank reads as `'calculate'`, so every form/test that predates the measurement-mode tabs validates as before. */
    measurementMode: z
      .enum(['calculate', 'total'])
      .optional()
      .transform((value) => value ?? 'calculate'),
    /** The AREA/VOLUME "Enter Total" value — only required (and only priced) in that mode. */
    // Its 2-decimal rule needs the line's dimensions, so it's checked in `totalMeasurementDecimalsRule`.
    totalMeasurement: optionalDecimalField(totalMeasurementLabel, { ...MEASURE_LIMIT, decimals: Infinity }),
    /** Absent/blank reads as `'unit'`, so every form/test that predates the Total Item Price toggle validates as before. */
    priceMode: z
      .enum(['unit', 'total'])
      .optional()
      .transform((value) => value ?? 'unit'),
    // Which of the two is required depends on `priceMode` — see `priceModeRules`.
    unitPrice: optionalDecimalField('unit price', PRICE_LIMIT),
    totalPrice: optionalDecimalField('total item price', PRICE_LIMIT),
    discountPercent: optionalPercentField,
    taxPercent: optionalPercentField,
  });

const baseInvoiceLineFormSchema = buildBaseInvoiceLineFormSchema('quantity');

/**
 * Unit Price is required only for a `'unit'` line and Total Item Price only
 * for a `'total'` line — the two are never both required, and a leftover
 * value typed under the other mode is ignored (and zeroed on save by
 * `formValuesToInvoiceLineInput`), not validated.
 */
const priceModeRules = (
  values: { priceMode: 'unit' | 'total'; unitPrice: number | null; totalPrice: number | null },
  ctx: z.RefinementCtx,
) => {
  if (values.priceMode === 'total') {
    if (values.totalPrice === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['totalPrice'], message: 'Enter a valid total item price.' });
    }
  } else if (values.unitPrice === null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['unitPrice'], message: 'Enter a valid unit price.' });
  }
};

/**
 * A typed total has at most 2 decimals like every other input. The one exception is the exact area/volume carried
 * over from the line's own dimensions when it was switched to Enter Total (3.5 × 2.25 = 7.875): rejecting or
 * rounding that would change the price (TC-INV-024).
 */
const totalMeasurementDecimalsRule =
  (pricingMethodId: InvoiceTypeId) =>
  (
    values: Record<'totalMeasurement' | 'length' | 'width' | 'height', number | null>,
    ctx: z.RefinementCtx,
  ) => {
    const total = values.totalMeasurement;
    // Text that failed its own format check is still a string here, and already has its error.
    if (typeof total !== 'number' || decimalFromNumber(total).scale <= MEASURE_LIMIT.decimals) {
      return;
    }
    const calculated = calculatedMeasurementText(pricingMethodId, values);
    if (calculated === null || Number(calculated) !== total) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['totalMeasurement'], message: DECIMAL_PLACES_MESSAGE });
    }
  };

/** Every unit picker a line can show — one per pricing method (Custom can only add the generic `unit`). */
export const LINE_UNIT_FIELD_KEYS = ['unit', 'weightUnit', 'lengthUnit', 'timeUnit'] as const;

export const UNIT_REQUIRED_MESSAGE = 'Select a unit.';

/**
 * Whichever unit picker the line's field set shows must have a unit chosen
 * — for every pricing method, in both price modes and both measurement
 * modes. Validation only: units are still stored as nullable text and never
 * take part in the calculation.
 */
const requiredUnitRules =
  (fields: InvoiceFieldConfig['fields']) =>
  (values: Record<(typeof LINE_UNIT_FIELD_KEYS)[number], string | null>, ctx: z.RefinementCtx) => {
    for (const key of LINE_UNIT_FIELD_KEYS) {
      if (fields.some((field) => field.key === key) && !values[key]) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: UNIT_REQUIRED_MESSAGE });
      }
    }
  };

type LineFormOutputValues = z.output<typeof baseInvoiceLineFormSchema>;

/**
 * Validates the line's *calculated* results, not just each input (BUG-06):
 * the billable quantity (area/volume multiply measurements) and the line's
 * subtotal/total must stay within the defined limits. Runs only once every
 * field is individually valid (Zod skips object refinements otherwise).
 */
const calculatedLimitRules =
  (pricingMethodId: InvoiceTypeId) => (values: LineFormOutputValues, ctx: z.RefinementCtx) => {
    if (!allNumericFieldsParsed(values)) {
      // Another field is invalid and already has its own error; the line can't be saved either way. The
      // calculated limits are checked again once every input is valid.
      return;
    }
    const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
    const calc = calculateLineTotal(
      {
        quantity: values.quantity,
        weight: values.weight,
        length: values.length,
        width: values.width,
        height: values.height,
        measurementMode: values.measurementMode,
        totalMeasurement: values.totalMeasurement,
        priceMode: values.priceMode,
        unitPrice: values.unitPrice ?? 0,
        totalPrice: values.totalPrice,
        discountPercent: values.discountPercent,
        taxPercent: values.taxPercent,
      },
      pricingMethodId,
    );
    if (
      (calculationKind === 'area' || calculationKind === 'volume') &&
      !(calc.calculatedQuantity <= MAX_CALCULATED_QUANTITY)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [values.measurementMode === 'total' ? 'totalMeasurement' : 'length'],
        message: `The calculated ${calculationKind} can't be more than ${formatLimit(MAX_CALCULATED_QUANTITY)}.`,
      });
      return;
    }
    if (!isMoneyWithinLimit(calc.subtotal) || !isMoneyWithinLimit(calc.lineTotal)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [values.priceMode === 'total' ? 'totalPrice' : 'unitPrice'],
        message: `This line's total can't be more than ${formatLimit(MONEY_LIMIT.max)}.`,
      });
    }
  };

/** The base schema with only the price-mode rules (and calculated limits, as a General line) layered on — used where the method isn't known/relevant (e.g. some existing tests). */
export const invoiceLineFormSchema = baseInvoiceLineFormSchema
  .superRefine(priceModeRules)
  .superRefine(totalMeasurementDecimalsRule('general'))
  .superRefine(calculatedLimitRules('general'));

/**
 * Per-Pricing-Method requirements (§20 of the brief), layered onto the base
 * schema exactly like `domain/item/validation.ts`'s `itemFormSchema` does:
 * WEIGHT requires weight > 0, AREA requires length/width > 0, VOLUME also
 * requires height > 0, LENGTH requires length > 0, TIME requires a
 * duration > 0 (carried in the `quantity` field for that method), and the
 * plain quantity-priced methods (General/Quantity/Service/Custom) require
 * quantity > 0 whenever the resolved field set includes Quantity.
 *
 * `fieldConfig` is the line editor's resolved field set — it's what decides
 * whether a Custom method shows (and so requires) Quantity. A cleared
 * required Quantity is reported as "Quantity is required." rather than being
 * saved as 1 (BUG-05). Omitted, it resolves the method's own fixed fields
 * (Custom with no extra fields then has no Quantity to require).
 */
export function invoiceLineFormSchemaForPricingMethod(pricingMethodId: InvoiceTypeId, fieldConfig?: InvoiceFieldConfig) {
  const definition = getInvoiceTypeDefinition(pricingMethodId);
  const { calculationKind } = definition;
  const fields = (fieldConfig ?? resolveInvoiceFieldConfig({ invoiceTypeId: pricingMethodId, customFieldKeys: [] })).fields;
  const requiresQuantity = fields.some((field) => field.key === 'quantity');
  const quantityLabel = calculationKind === 'time' ? 'duration' : 'quantity';
  const directTotal = usesSeparateTotalMeasurement(pricingMethodId);
  const schema = buildBaseInvoiceLineFormSchema(quantityLabel, definition.totalMeasurementLabel.toLowerCase())
    .superRefine(priceModeRules)
    .superRefine(totalMeasurementDecimalsRule(pricingMethodId))
    .superRefine(requiredUnitRules(fields))
    .superRefine((values, ctx) => {
    const positive = (value: number | null, field: keyof typeof values, message: string) => {
      if (value !== null && typeof value !== 'number') {
        // Unparsed text: the field's own format error ("… can't be negative." / "Enter a valid …") already says what's wrong.
        return;
      }
      if (value === null || value <= 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: [field], message });
      }
    };
    switch (calculationKind) {
      case 'weight':
        positive(values.weight, 'weight', 'Enter a weight greater than 0.');
        break;
      case 'length':
        positive(values.length, 'length', 'Enter a length greater than 0.');
        break;
      case 'area':
      case 'volume':
        if (directTotal && values.measurementMode === 'total') {
          // Enter Total: only the entered total counts — no dimensions are required (or invented).
          positive(values.totalMeasurement, 'totalMeasurement', `Enter a total ${calculationKind} greater than 0.`);
          break;
        }
        positive(values.length, 'length', 'Enter a length greater than 0.');
        positive(values.width, 'width', 'Enter a width greater than 0.');
        if (calculationKind === 'volume') {
          positive(values.height, 'height', 'Enter a height greater than 0.');
        }
        break;
      case 'time':
        positive(values.quantity, 'quantity', 'Enter a duration greater than 0.');
        break;
      case 'quantityTimesPrice':
      default:
        if (requiresQuantity && values.quantity === null) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quantity'], message: 'Quantity is required.' });
        } else if (values.quantity !== null) {
          positive(values.quantity, 'quantity', 'Enter a quantity greater than 0.');
        }
        break;
    }
  })
    .superRefine(calculatedLimitRules(pricingMethodId));
  // The inactive measurement mode's unusable inputs are dropped before any
  // field is validated, so a stale value can never block a save or reach the
  // price. Typed as the inner schema: the preprocess only rewrites values.
  return z.preprocess(dropInactiveMeasurementInputs(pricingMethodId), schema) as unknown as typeof schema;
}

/**
 * Before validation, blanks every measurement input of the line's *inactive*
 * mode that isn't a usable number — Calculate mode ignores the Enter Total
 * field; Enter Total (AREA/VOLUME) ignores length/width/height. Usable
 * values are kept (so switching back restores them) but never priced:
 * `derivePricingQuantity` only reads the active mode's inputs. Methods with a
 * single measurement input reuse it for both modes and have no separate
 * total, so that field is always dropped for them.
 */
function dropInactiveMeasurementInputs(pricingMethodId: InvoiceTypeId) {
  return (raw: unknown): unknown => {
    if (!raw || typeof raw !== 'object') {
      return raw;
    }
    const values = { ...(raw as Record<string, unknown>) };
    if (!usesSeparateTotalMeasurement(pricingMethodId)) {
      values.totalMeasurement = '';
      return values;
    }
    const totalMode = values.measurementMode === 'total';
    const inactive = totalMode ? ['length', 'width', 'height'] : ['totalMeasurement'];
    for (const key of inactive) {
      const value = values[key];
      if (typeof value === 'string' && value.trim() !== '' && !isValidDecimalText(value, MEASURE_LIMIT)) {
        values[key] = '';
      }
    }
    return values;
  };
}

export type InvoiceLineFormValues = z.input<typeof baseInvoiceLineFormSchema>;
export type InvoiceLineFormOutput = z.output<typeof baseInvoiceLineFormSchema>;

const isoDatePattern = /^\d{4}-\d{2}-\d{2}$/;

/** Rejects both malformed strings and calendar-invalid dates (e.g. `2026-02-30`). */
function isValidCalendarDate(value: string): boolean {
  if (!isoDatePattern.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const requiredDateField = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: 'Enter a valid date (YYYY-MM-DD).' });

const optionalDateField = optionalTrimmed().refine(
  (value) => value === null || isValidCalendarDate(value),
  { message: 'Enter a valid date (YYYY-MM-DD).' },
);

export const invoiceDetailsFormSchema = z
  .object({
    issueDate: requiredDateField,
    dueDate: optionalDateField,
    notes: optionalTrimmed(),
    terms: optionalTrimmed(),
  })
  .refine((data) => !data.dueDate || data.dueDate >= data.issueDate, {
    message: 'Due date cannot be before the issue date.',
    path: ['dueDate'],
  });

export type InvoiceDetailsFormValues = z.input<typeof invoiceDetailsFormSchema>;
export type InvoiceDetailsFormOutput = z.output<typeof invoiceDetailsFormSchema>;

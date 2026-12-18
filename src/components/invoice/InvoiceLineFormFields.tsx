import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Controller, useController, useWatch, type Control } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { DropdownPicker } from '@/components/business/DropdownPicker';
import { accessibleFieldName, FormField, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import { MeasurementModeToggle } from '@/components/shared/MeasurementModeToggle';
import { PriceModeToggle } from '@/components/shared/PriceModeToggle';
import { UnitOptionPicker } from '@/components/shared/UnitOptionPicker';
import { calculateLineTotal } from '@/domain/invoice/calculations';
import {
  decimalLimitMessage,
  isMoneyWithinLimit,
  isValidDecimalText,
  parseDecimalText,
  MAX_CALCULATED_QUANTITY,
  MEASURE_LIMIT,
  PRICE_LIMIT,
} from '@/domain/shared/numericLimits';
import type { InvoiceLineFormOutput, InvoiceLineFormValues } from '@/domain/invoice/validation';
import {
  calculatedMeasurementText,
  describeCalculatedQuantity,
  describeLineMeasurement,
  getMeasurementFieldKeys,
  usesSeparateTotalMeasurement,
} from '@/domain/invoiceType/calculators';
import type { UnitFieldKind } from '@/domain/invoiceType/customUnits';
import { getFieldDefinition, type FieldKey } from '@/domain/invoiceType/fieldCatalog';
import { PRICING_METHOD_OPTIONS, getInvoiceTypeDefinition, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { getFieldLabel, type InvoiceFieldConfig } from '@/domain/invoiceType/types';
import { formatUnitPrice } from '@/domain/business/currency';
import { DISPLAY_DECIMALS, formatMeasure, truncateToFixed } from '@/domain/shared/numberDisplay';
import { useCurrencyCode, useCurrencySymbol, useFormatMoney } from '@/state/currencyContext';
import { CurrencyIcon } from '@/components/shared/CurrencyIcon';
import { DictationButton } from '@/components/shared/dictation/DictationButton';
import { MIN_TOUCH_TARGET } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

/** Matches the exact `useForm<InvoiceLineFormValues, unknown, InvoiceLineFormOutput>()` shape the screen uses. */
type InvoiceLineFormControl = Control<InvoiceLineFormValues, unknown, InvoiceLineFormOutput>;

interface Props {
  control: InvoiceLineFormControl;
  errors: Record<string, { message?: string } | undefined>;
  /** Which fields to render, and which pricing method they belong to (for method-specific labels/units) — resolved once by the screen from the invoice's Pricing Method. */
  fieldConfig: InvoiceFieldConfig;
  /**
   * Whether the Pricing Method field above Item Name is an editable dropdown
   * rather than a read-only label. Only true for a brand-new line on an
   * invoice that has no items yet (the screen decides this — every other
   * line must match the invoice's already-established pricing method, see
   * `assertLinesMatchPricingMethod`).
   */
  pricingMethodEditable?: boolean;
  /** Required when `pricingMethodEditable` is true — picking a new method re-resolves `fieldConfig` and re-renders the fields below it. */
  onPricingMethodChange?: (invoiceTypeId: InvoiceTypeId) => void;
}

/** Matches the Stitch "Discount" preset chips — the 0/5/10% presets write into the real `discountPercent` field. */
const DISCOUNT_PRESETS = ['0', '5', '10'];

/**
 * The line-item form shared by "add from catalog" fine-tuning and "add a
 * manual line" (both routed through `EditInvoiceLineScreen`) — one
 * implementation so the two entry points can never drift apart, mirroring
 * `ItemFormFields`. This is the app's one reusable `InvoiceLineEditor`: it
 * never hard-codes a field list per pricing method, only walks whatever
 * `fieldConfig` resolved (`resolveInvoiceFieldConfig`). Item Name and Unit
 * Price always render (every pricing method includes them — see
 * `fieldCatalog.ts`'s `alwaysIncluded`); every other field only renders when
 * `fieldConfig` includes it, with its label resolved per-method (e.g. TIME's
 * "Duration" instead of the generic "Quantity").
 *
 * Restyled into Stitch's "Edit Line Item" card sections. Every existing
 * `Controller`/`testID` is unchanged — `EditInvoiceLineScreen`'s tests assert
 * on `field-itemName`, `field-quantity`, `field-weight`, `field-length`,
 * `field-unitPrice`, etc. directly.
 *
 * The Pricing card also carries a per-line Unit Price / Total Item Price
 * toggle (`priceMode`, independent of the invoice's single Pricing Method):
 * Unit Price shows `field-unitPrice` (quantity × price); Total Item Price
 * swaps it for `field-totalPrice`, used as the line subtotal as-is. The
 * measurement fields stay visible in both modes.
 *
 * The Measurement card carries a second, independent per-line toggle —
 * Calculate / Enter Total (`measurementMode`). Calculate shows the method's
 * own measurement inputs (AREA: length + width) and formula; Enter Total
 * shows one "Total Area"-style input plus its unit. Only AREA/VOLUME get a
 * separate `field-totalMeasurement` input; every other method reuses its
 * single measurement input under its "Total …" label (see
 * `usesSeparateTotalMeasurement`). The chosen measurement then feeds the
 * unchanged Unit Price / Total Item Price pricing.
 *
 * New real addition: a "Line Total Preview" card computed live via
 * `calculateLineTotal` (the same function `CreateInvoiceItemsScreen`/
 * `InvoiceReviewScreen` use to freeze the real snapshot at save time) — this
 * screen previously showed no running total at all while editing.
 */
export function InvoiceLineFormFields({
  control,
  errors,
  fieldConfig,
  pricingMethodEditable,
  onPricingMethodChange,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const has = (key: string) => fieldConfig.fields.some((field) => field.key === key);
  const label = (key: Parameters<typeof getFieldLabel>[1]) => getFieldLabel(fieldConfig.invoiceTypeId, key);
  const priceMode = useWatch({ control, name: 'priceMode' });
  const measurementMode = useWatch({ control, name: 'measurementMode' }) === 'total' ? 'total' : 'calculate';

  // The method's billable-measurement inputs (e.g. AREA: length + width) and
  // their unit — what the Calculate / Enter Total tabs switch between. Any
  // other physical field (only possible on Custom, where it is descriptive
  // and never priced) stays in the Logistics & Dimensions card below.
  const measurementKeys = getMeasurementFieldKeys(fieldConfig.invoiceTypeId);
  const measurementInputs = measurementKeys.inputs.filter(has);
  const measurementUnitKey = has(measurementKeys.unit) ? measurementKeys.unit : null;
  const hasMeasurement = measurementInputs.length > 0;
  const separateTotal = usesSeparateTotalMeasurement(fieldConfig.invoiceTypeId);
  const totalLabel = getInvoiceTypeDefinition(fieldConfig.invoiceTypeId).totalMeasurementLabel;
  const { calculationKind } = getInvoiceTypeDefinition(fieldConfig.invoiceTypeId);
  const unitSuffix = calculationKind === 'area' ? '²' : calculationKind === 'volume' ? '³' : '';
  const otherDimensionKeys = (['weight', 'weightUnit', 'length', 'width', 'height', 'lengthUnit'] as const).filter(
    (key) => has(key) && !measurementInputs.includes(key) && key !== measurementUnitKey,
  );

  /** One measurement input; in Enter Total mode a single-input method reuses it under its "Total …" label. */
  const renderMeasurementInput = (key: FieldKey) => {
    const inputLabel = `${measurementMode === 'total' ? totalLabel : label(key)} *`;
    return (
      <Field
        key={key}
        name={key as keyof InvoiceLineFormValues}
        label={inputLabel}
        control={control}
        errors={errors}
        keyboardType="decimal-pad"
      />
    );
  };

  return (
    <>
      {/* Pricing Method */}
      <View style={styles.card}>
        {pricingMethodEditable && onPricingMethodChange ? (
          <DropdownPicker
            label="Pricing Method"
            options={PRICING_METHOD_OPTIONS}
            value={fieldConfig.invoiceTypeId}
            onChange={onPricingMethodChange}
            testID="field-pricingMethod"
          />
        ) : (
          <View style={styles.readonlyRow} testID="field-pricingMethod-readonly">
            <Text style={styles.readonlyLabel}>Pricing Method</Text>
            <Text style={styles.readonlyValue}>{getInvoiceTypeDefinition(fieldConfig.invoiceTypeId).label}</Text>
          </View>
        )}
      </View>

      {/* Line Details */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="edit-3" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Line Details</Text>
        </View>
        <Field name="itemName" label={`${label('itemName')} *`} control={control} errors={errors} />
        {has('description') && (
          <DictatableField name="description" label={label('description')} control={control} errors={errors} multiline />
        )}
        {has('sku') && <Field name="sku" label={label('sku')} control={control} errors={errors} />}
      </View>

      {/* Measurement — Calculate / Enter Total tabs (independent of the Unit Price / Total Item Price tabs below) */}
      {hasMeasurement ? (
        <View style={styles.card} testID="measurement-card">
          <View style={styles.cardHeaderRow}>
            <Feather name="maximize-2" size={16} color={colors.primary} />
            <Text style={styles.cardTitle}>Measurement</Text>
          </View>
          <MeasurementModeField control={control} fieldConfig={fieldConfig} />
          {measurementMode === 'total' && separateTotal ? (
            <>
              <TotalMeasurementField label={`${totalLabel} *`} control={control} errors={errors} fieldConfig={fieldConfig} />
              {measurementUnitKey && (
                <SelectField name={measurementUnitKey} fieldKey={measurementUnitKey} control={control} labelSuffix={unitSuffix} errors={errors} />
              )}
            </>
          ) : (
            <>
              {measurementInputs.map(renderMeasurementInput)}
              {measurementUnitKey && <SelectField name={measurementUnitKey} fieldKey={measurementUnitKey} control={control} errors={errors} />}
              {separateTotal && <CalculatedMeasurement control={control} fieldConfig={fieldConfig} />}
            </>
          )}
        </View>
      ) : (
        // A Custom method without Quantity has no measurement to enter — only its unit, if chosen.
        has('unit') && (
          <View style={styles.card}>
            <SelectField name="unit" fieldKey="unit" control={control} errors={errors} />
          </View>
        )
      )}

      {/* Pricing */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <CurrencyIcon size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Pricing</Text>
        </View>
        <PriceModeField control={control} />
        {priceMode === 'total' ? (
          <PriceField name="totalPrice" label="Total Item Price *" control={control} errors={errors} />
        ) : (
          <PriceField name="unitPrice" label={`${label('unitPrice')} *`} control={control} errors={errors} />
        )}
        {has('tax') && (
          <Field name="taxPercent" label={`${label('tax')} (%)`} control={control} errors={errors} keyboardType="decimal-pad" />
        )}
        {has('discount') && (
          <View style={styles.fieldGroup}>
            <View style={styles.discountHeaderRow}>
              <Text style={styles.label} {...hiddenFromScreenReader}>{`${label('discount')} (%)`}</Text>
              <Text style={styles.discountCaption}>Applied to line net</Text>
            </View>
            <View style={styles.discountRow}>
              <View style={styles.discountInputWrap}>
                <Field
                  name="discountPercent"
                  label=""
                  accessibilityLabel={`${label('discount')} percent`}
                  control={control}
                  errors={errors}
                  keyboardType="decimal-pad"
                />
              </View>
              {DISCOUNT_PRESETS.map((preset) => (
                <DiscountPresetChip key={preset} value={preset} control={control} />
              ))}
            </View>
          </View>
        )}
      </View>

      {/* Logistics & Dimensions */}
      {otherDimensionKeys.length > 0 && (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Feather name="package" size={16} color={colors.primary} />
            <Text style={styles.cardTitle}>Logistics &amp; Dimensions</Text>
          </View>
          {otherDimensionKeys.map((key) =>
            key === 'weightUnit' || key === 'lengthUnit' ? (
              <SelectField key={key} name={key} fieldKey={key} control={control} errors={errors} />
            ) : (
              <Field
                key={key}
                name={key}
                label={`${label(key)} *`}
                control={control}
                errors={errors}
                keyboardType="decimal-pad"
              />
            ),
          )}
        </View>
      )}

      <LineTotalPreview control={control} fieldConfig={fieldConfig} />
    </>
  );
}

/** Live "Line Total Preview" — real math via the same `calculateLineTotal` the rest of the app freezes at save time. Previously this screen showed no running total at all. */
function LineTotalPreview({ control, fieldConfig }: { control: InvoiceLineFormControl; fieldConfig: InvoiceFieldConfig }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const values = useWatch({ control });
  const formatMoney = useFormatMoney();
  const currencyCode = useCurrencyCode();
  // Reads '12,50' as 12.50, like the schema does (M-09).
  const toNum = (v: unknown): number | null => parseDecimalText(v);

  const isTotalMode = values.priceMode === 'total';
  // A shown-but-cleared Quantity previews as 0, not the calculator's "no
  // quantity field ⇒ 1" fallback — the line can't be saved that way (BUG-05).
  const hasQuantityField = fieldConfig.fields.some((field) => field.key === 'quantity');
  const measurementMode = values.measurementMode === 'total' ? 'total' : 'calculate';
  const measurements = {
    quantity: toNum(values.quantity) ?? (hasQuantityField ? 0 : null),
    weight: toNum(values.weight),
    length: toNum(values.length),
    width: toNum(values.width),
    height: toNum(values.height),
    measurementMode,
    totalMeasurement: toNum(values.totalMeasurement),
  } as const;
  const calc = calculateLineTotal(
    {
      ...measurements,
      priceMode: isTotalMode ? 'total' : 'unit',
      unitPrice: toNum(values.unitPrice) ?? 0,
      totalPrice: toNum(values.totalPrice),
      discountPercent: toNum(values.discountPercent),
      taxPercent: toNum(values.taxPercent),
    },
    fieldConfig.invoiceTypeId,
  );
  const withUnits = {
    ...measurements,
    unit: values.unit ?? null,
    weightUnit: values.weightUnit ?? null,
    lengthUnit: values.lengthUnit ?? null,
    timeUnit: values.timeUnit ?? null,
  };
  // AREA/VOLUME show their breakdown ("12 m × 12 m = 144 m²", or just "144 m²"
  // for an entered total) — the same text the line list and PDF show; every
  // other method shows its billable quantity as before.
  const quantityText =
    (usesSeparateTotalMeasurement(fieldConfig.invoiceTypeId)
      ? describeLineMeasurement(fieldConfig.invoiceTypeId, withUnits)
      : null) ?? describeCalculatedQuantity(fieldConfig.invoiceTypeId, withUnits);

  // Raw, not-yet-validated input can be far outside the app's limits (BUG-06).
  // Rather than preview exponent notation ("$1e+21") or totals that have
  // already lost precision, show a dash until the input is back in range —
  // the field errors explain what to change.
  const textOverLimit = (value: unknown, limit: typeof MEASURE_LIMIT) =>
    typeof value === 'string' && decimalLimitMessage(value, limit, 'Value') !== null;
  // Only the active measurement mode's inputs count (a stale, hidden dimension never blanks the preview).
  const activeMeasureTexts =
    measurementMode === 'total' && usesSeparateTotalMeasurement(fieldConfig.invoiceTypeId)
      ? [values.quantity, values.weight]
      : [values.quantity, values.weight, values.length, values.width, values.height];
  // A total carried over from the dimensions keeps its exact decimals (7.875), so only its size is checked.
  const totalLimit =
    values.totalMeasurement && values.totalMeasurement === calculatedMeasurementTotal(fieldConfig.invoiceTypeId, values)
      ? { ...MEASURE_LIMIT, decimals: Infinity }
      : MEASURE_LIMIT;
  const outOfRange =
    activeMeasureTexts.some((v) => textOverLimit(v, MEASURE_LIMIT)) ||
    (measurementMode === 'total' && textOverLimit(values.totalMeasurement, totalLimit)) ||
    [values.unitPrice, values.totalPrice].some((v) => textOverLimit(v, PRICE_LIMIT)) ||
    !(calc.calculatedQuantity <= MAX_CALCULATED_QUANTITY) ||
    !isMoneyWithinLimit(calc.subtotal) ||
    !isMoneyWithinLimit(calc.lineTotal);
  // Malformed or negative input (`-5`, `1..5`, `abc`, `1,000`, a 101% discount) isn't "too large" — it's invalid,
  // and its field error says why (QA BUG-02). Checked before the limits so the preview never blames the amount.
  const malformed = (value: unknown) =>
    typeof value === 'string' && value.trim() !== '' && parseDecimalText(value) === null;
  const invalidPercent = (value: unknown) => malformed(value) || (parseDecimalText(value) ?? 0) > 100;
  const invalidInput =
    activeMeasureTexts.some(malformed) ||
    (measurementMode === 'total' && usesSeparateTotalMeasurement(fieldConfig.invoiceTypeId) && malformed(values.totalMeasurement)) ||
    malformed(isTotalMode ? values.totalPrice : values.unitPrice) ||
    invalidPercent(values.discountPercent) ||
    invalidPercent(values.taxPercent);
  const hidden = invalidInput || outOfRange;
  const money = (amount: number) => (hidden ? '—' : formatMoney(amount));

  return (
    <View style={styles.previewCard} testID="invoice-line-total-preview">
      <View style={styles.previewHeaderRow}>
        <View style={styles.previewHeaderLeft}>
          <Feather name="hash" size={16} color={colors.primary} />
          <Text style={styles.previewTitle}>Line Total Preview</Text>
        </View>
      </View>
      <View style={styles.previewRow}>
        <Text style={styles.previewRowLabel}>Quantity</Text>
        <Text style={styles.previewRowValue} testID="invoice-line-preview-quantity">{hidden ? '—' : quantityText}</Text>
      </View>
      {isTotalMode ? (
        <View style={styles.previewRow}>
          <Text style={styles.previewRowLabel}>Total Item Price (not multiplied by quantity)</Text>
          <Text style={styles.previewRowValue} testID="invoice-line-preview-subtotal">{money(calc.subtotal)}</Text>
        </View>
      ) : (
        <View style={styles.previewRow}>
          <Text style={styles.previewRowLabel}>{`× ${hidden ? '—' : formatUnitPrice(toNum(values.unitPrice) ?? 0, currencyCode)} unit price`}</Text>
          <Text style={styles.previewRowValue} testID="invoice-line-preview-subtotal">{money(calc.subtotal)}</Text>
        </View>
      )}
      {!hidden && calc.discountAmount > 0 && (
        <View style={styles.previewRow}>
          <Text style={styles.previewRowLabel} testID="invoice-line-preview-discount-label">
            {`Discount (${formatMeasure(toNum(values.discountPercent) ?? 0)}%)`}
          </Text>
          <Text style={styles.previewRowValue} testID="invoice-line-preview-discount">-{formatMoney(calc.discountAmount)}</Text>
        </View>
      )}
      {!hidden && calc.taxAmount > 0 ? (
        <View style={styles.previewRow}>
          <Text style={styles.previewRowLabel} testID="invoice-line-preview-tax-label">
            {`Tax (${formatMeasure(toNum(values.taxPercent) ?? 0)}%)`}
          </Text>
          <Text style={styles.previewRowValue} testID="invoice-line-preview-tax">+{formatMoney(calc.taxAmount)}</Text>
        </View>
      ) : (
        <View style={styles.previewRow}>
          <Text
            style={styles.previewRowLabel}
            testID={invalidInput ? 'invoice-line-preview-invalid' : outOfRange ? 'invoice-line-preview-out-of-range' : undefined}
          >
            {invalidInput
              ? 'Fix the highlighted fields to see the total'
              : outOfRange
                ? 'Amounts are too large to preview'
                : 'No tax'}
          </Text>
        </View>
      )}
      <View style={styles.previewGrossRow}>
        <Text style={styles.previewGrossLabel}>Line Total</Text>
        <Text style={styles.previewGrossValue}>{money(calc.lineTotal)}</Text>
      </View>
    </View>
  );
}

/**
 * Per-line Calculate / Enter Total switch — writes the real `measurementMode`
 * form field. Switching to Enter Total prefills the total with the exact
 * calculated measurement when it's valid (AREA/VOLUME — the other methods
 * reuse their single input, which already holds the total). Switching back
 * never derives dimensions from a total: the earlier inputs are simply still
 * in form state.
 */
function MeasurementModeField({ control, fieldConfig }: { control: InvoiceLineFormControl; fieldConfig: InvoiceFieldConfig }) {
  const { field } = useController({ control, name: 'measurementMode' });
  const { field: totalField } = useController({ control, name: 'totalMeasurement' });
  const [length, width, height] = useWatch({ control, name: ['length', 'width', 'height'] });
  const value = field.value === 'total' ? 'total' : 'calculate';

  const handleChange = (next: 'calculate' | 'total') => {
    if (next === 'total' && value !== 'total') {
      const calculated = calculatedMeasurementTotal(fieldConfig.invoiceTypeId, { length, width, height });
      if (calculated != null) {
        // A calculated area/volume may exceed what a total can be typed as; start empty then, never on an older total.
        totalField.onChange(Number(calculated) <= MEASURE_LIMIT.max ? calculated : '');
      }
    }
    field.onChange(next);
  };

  return <MeasurementModeToggle value={value} onChange={handleChange} testID="field-measurementMode" />;
}

/**
 * The Enter Total input. A total carried over from the dimensions is *shown* with 2 decimals (7.875 → "7.87") like
 * every other number, while the form keeps the exact value, so switching modes never changes the price
 * (TC-INV-024). Once the user edits the field, what they typed is the total.
 */
function TotalMeasurementField({
  label,
  control,
  errors,
  fieldConfig,
}: {
  label: string;
  control: InvoiceLineFormControl;
  errors: Record<string, { message?: string } | undefined>;
  fieldConfig: InvoiceFieldConfig;
}) {
  const { field } = useController({ control, name: 'totalMeasurement' });
  const [length, width, height] = useWatch({ control, name: ['length', 'width', 'height'] });
  const exact = field.value ?? '';
  const carriedOver = exact !== '' && exact === calculatedMeasurementTotal(fieldConfig.invoiceTypeId, { length, width, height });
  const shown = carriedOver ? truncateToFixed(Number(exact), 0) : exact;
  return (
    <FormField
      label={label}
      placeholder="0"
      keyboardType="decimal-pad"
      value={shown}
      // An ignored keystroke (a third decimal) comes back as the shown text: not an edit, so the exact value stays.
      onChangeText={(next) => {
        if (next !== shown) field.onChange(next);
      }}
      onBlur={field.onBlur}
      error={errors.totalMeasurement?.message}
      testID="field-totalMeasurement"
    />
  );
}

/** "Calculated area: 144 m²" under the Calculate-mode dimensions — shown once every dimension is a valid number. */
function CalculatedMeasurement({ control, fieldConfig }: { control: InvoiceLineFormControl; fieldConfig: InvoiceFieldConfig }) {
  const styles = useStyles();
  const [length, width, height, lengthUnit] = useWatch({ control, name: ['length', 'width', 'height', 'lengthUnit'] });
  const total = calculatedMeasurementTotal(fieldConfig.invoiceTypeId, { length, width, height });
  if (total == null) {
    return null;
  }
  const { calculationKind } = getInvoiceTypeDefinition(fieldConfig.invoiceTypeId);
  const text = describeCalculatedQuantity(fieldConfig.invoiceTypeId, {
    quantity: null,
    weight: null,
    length: Number(length),
    width: Number(width),
    height: height ? Number(height) : null,
    lengthUnit: typeof lengthUnit === 'string' && lengthUnit ? lengthUnit : null,
  });
  return (
    <Text style={styles.calculatedText} testID="measurement-calculated">
      {`Calculated ${calculationKind}: ${text}`}
    </Text>
  );
}

/**
 * The calculated AREA/VOLUME measurement from the current dimension text, or
 * `null` when it isn't usable yet (a dimension missing, malformed, ≤ 0 or out
 * of range, or a result below 0.01, which would show as 0) — as exact decimal
 * text, never rounded. It can be above `MEASURE_LIMIT.max`, so check that
 * before prefilling Enter Total.
 */
function calculatedMeasurementTotal(
  pricingMethodId: InvoiceFieldConfig['invoiceTypeId'],
  text: { length?: string | null; width?: string | null; height?: string | null },
): string | null {
  if (!usesSeparateTotalMeasurement(pricingMethodId)) {
    return null;
  }
  const { calculationKind } = getInvoiceTypeDefinition(pricingMethodId);
  const required = calculationKind === 'volume' ? [text.length, text.width, text.height] : [text.length, text.width];
  if (!required.every((value) => isValidDecimalText(value, MEASURE_LIMIT) && (parseDecimalText(value) ?? 0) > 0)) {
    return null;
  }
  const total = calculatedMeasurementText(pricingMethodId, {
    length: parseDecimalText(text.length),
    width: parseDecimalText(text.width),
    height: parseDecimalText(text.height),
  });
  return total !== null && Number(total) >= 10 ** -DISPLAY_DECIMALS && Number(total) <= MAX_CALCULATED_QUANTITY ? total : null;
}

/** Per-line Unit Price / Total Item Price switch — writes the real `priceMode` form field. Both prices stay in form state, so toggling never loses what was typed. */
function PriceModeField({ control }: { control: InvoiceLineFormControl }) {
  const { field } = useController({ control, name: 'priceMode' });
  return <PriceModeToggle value={field.value === 'total' ? 'total' : 'unit'} onChange={field.onChange} testID="field-priceMode" />;
}

/** One Discount preset chip — writes its value straight into the real `discountPercent` field on press. */
function DiscountPresetChip({ value, control }: { value: string; control: InvoiceLineFormControl }) {
  const styles = useStyles();
  const { field } = useController({ control, name: 'discountPercent' });
  const currentValue = typeof field.value === 'string' ? field.value : '';
  const selected = currentValue === value;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${value}% discount`}
      accessibilityState={{ selected }}
      onPress={() => field.onChange(value)}
      style={[styles.presetChip, selected && styles.presetChipSelected]}
    >
      <Text style={[styles.presetChipText, selected && styles.presetChipTextSelected]}>{value}%</Text>
    </Pressable>
  );
}

/** Local helper to cut down on per-field Controller boilerplate above. */
function Field({
  name,
  label,
  control,
  errors,
  ...inputProps
}: {
  name: keyof InvoiceLineFormValues;
  label: string;
  control: InvoiceLineFormControl;
  errors: Record<string, { message?: string } | undefined>;
} & React.ComponentProps<typeof FormField>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => (
        <FormField
          // Numeric inputs open empty (M-08): the hint is a placeholder, never a pre-filled value.
          placeholder={inputProps.keyboardType === 'decimal-pad' ? '0' : undefined}
          {...inputProps}
          label={label}
          value={typeof value === 'string' ? value : String(value ?? '')}
          onChangeText={onChange}
          onBlur={onBlur}
          error={errors[name]?.message}
          testID={`field-${name}`}
        />
      )}
    />
  );
}

/**
 * Same as `Field`, plus a mic button beside the label that appends dictated
 * text through the same Controller `onChange` (so validation and form mapping
 * are untouched). The visible label is drawn here, so the input gets its
 * spoken name through `accessibilityLabel` instead.
 */
function DictatableField({
  name,
  label,
  control,
  errors,
  ...inputProps
}: {
  name: keyof InvoiceLineFormValues;
  label: string;
  control: InvoiceLineFormControl;
  errors: Record<string, { message?: string } | undefined>;
} & React.ComponentProps<typeof FormField>) {
  const styles = useStyles();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => {
        const text = typeof value === 'string' ? value : String(value ?? '');
        return (
          <View style={styles.fieldGroup}>
            <View style={styles.dictationLabelRow}>
              <Text style={styles.label} {...hiddenFromScreenReader}>
                {label}
              </Text>
              <DictationButton
                value={text}
                onChange={onChange}
                testID={`field-${name}-dictate`}
                accessibilityLabel={`Dictate ${accessibleFieldName(label)}`}
              />
            </View>
            <FormField
              {...inputProps}
              label=""
              accessibilityLabel={accessibleFieldName(label)}
              value={text}
              onChangeText={onChange}
              onBlur={onBlur}
              error={errors[name]?.message}
              testID={`field-${name}`}
            />
          </View>
        );
      }}
    />
  );
}

/** Same as `Field`, but overlays the business's own currency symbol to match Stitch's money input — used only for `unitPrice`. */
function PriceField({
  name,
  label,
  control,
  errors,
}: {
  name: keyof InvoiceLineFormValues;
  label: string;
  control: InvoiceLineFormControl;
  errors: Record<string, { message?: string } | undefined>;
}) {
  const styles = useStyles();
  const currencySymbol = useCurrencySymbol();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => (
        <View style={styles.fieldGroup}>
          <Text style={styles.label} {...hiddenFromScreenReader}>
            {label}
          </Text>
          <View style={styles.priceRow}>
            <Text style={styles.priceCurrency} {...hiddenFromScreenReader}>
              {currencySymbol}
            </Text>
            <View style={styles.priceInputWrap}>
              <FormField
                label=""
                accessibilityLabel={accessibleFieldName(label)}
                value={typeof value === 'string' ? value : String(value ?? '')}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="0.00"
                keyboardType="decimal-pad"
                error={errors[name]?.message}
                testID={`field-${name}`}
                style={styles.priceInput}
              />
            </View>
          </View>
        </View>
      )}
    />
  );
}

/** A unit dropdown (generic/weight/dimension/time) — its fixed choices come straight from the field catalog's `options`. */
function SelectField({
  name,
  fieldKey,
  control,
  errors,
  labelSuffix,
}: {
  name: keyof InvoiceLineFormValues;
  fieldKey: 'unit' | 'weightUnit' | 'lengthUnit' | 'timeUnit';
  control: InvoiceLineFormControl;
  errors?: Record<string, { message?: string } | undefined>;
  /** `'²'`/`'³'` for an AREA/VOLUME total: same stored length unit, labelled "m²"/"m³". */
  labelSuffix?: string;
}) {
  const styles = useStyles();
  const definition = getFieldDefinition(fieldKey);
  const kind: UnitFieldKind =
    fieldKey === 'unit' ? 'generic' : fieldKey === 'weightUnit' ? 'weight' : fieldKey === 'lengthUnit' ? 'length' : 'time';
  const error = errors?.[name]?.message;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange } }) => (
        <View style={styles.fieldGroup}>
          <UnitOptionPicker
            label={`${labelSuffix ? 'Unit' : definition.label} *`}
            kind={kind}
            value={typeof value === 'string' ? value : ''}
            onChange={onChange}
            testID={`field-${name}`}
            labelSuffix={labelSuffix}
            showAllUnits
            placeholder="Select unit"
          />
          {!!error && (
            <Text style={styles.errorText} testID={`field-${name}-error`}>
              {error}
            </Text>
          )}
        </View>
      )}
    />
  );
}

/** Fixed height of the price input, shared with the currency symbol overlay so the two stay aligned. */
const PRICE_INPUT_HEIGHT = 48;

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },

  readonlyRow: { gap: 4 },
  readonlyLabel: { fontSize: 12, color: colors.textMuted },
  readonlyValue: { fontSize: 16, fontWeight: '700', color: colors.text },

  fieldGroup: { gap: 6 },
  dictationLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  calculatedText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  errorText: { fontSize: 12, color: colors.danger },
  pressed: { opacity: 0.75 },

  // The symbol is pinned to the input box's own height (not centred on the
  // whole row), so an inline error below the input can't push it down.
  priceRow: { flexDirection: 'row', alignItems: 'flex-start' },
  priceCurrency: {
    position: 'absolute',
    left: 12,
    top: 0,
    height: PRICE_INPUT_HEIGHT,
    lineHeight: PRICE_INPUT_HEIGHT,
    includeFontPadding: false,
    zIndex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: colors.primary,
  },
  priceInputWrap: { flex: 1 },
  priceInput: { height: PRICE_INPUT_HEIGHT, paddingVertical: 0, paddingLeft: 24 },

  discountHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  discountCaption: { fontSize: 11, color: colors.textMuted },
  discountRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  discountInputWrap: { flexBasis: '100%' },
  presetChip: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  presetChipSelected: { backgroundColor: colors.primary },
  presetChipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  presetChipTextSelected: { color: colors.primaryText },

  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  previewHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  previewHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  previewTitle: { fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.4 },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between' },
  previewRowLabel: { fontSize: 12, color: colors.textMuted },
  previewRowValue: { fontSize: 12, color: colors.textMuted },
  previewGrossRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  previewGrossLabel: { fontSize: 13, fontWeight: '600', color: colors.text },
  previewGrossValue: { fontSize: 22, fontWeight: '700', color: colors.primary },
}));

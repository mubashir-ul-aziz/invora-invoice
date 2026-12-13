import { Feather } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { Controller, useController, useWatch, type Control } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { OptionPicker } from '@/components/business/OptionPicker';
import { accessibleFieldName, FormField, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import { PriceModeToggle } from '@/components/shared/PriceModeToggle';
import { UnitOptionPicker } from '@/components/shared/UnitOptionPicker';
import { getFieldDefinition } from '@/domain/invoiceType/fieldCatalog';
import type { UnitFieldKind } from '@/domain/invoiceType/customUnits';
import { PRICING_METHOD_OPTIONS, getInvoiceTypeDefinition, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { getFieldLabel } from '@/domain/invoiceType/types';
import { relevantOptionalFieldsForInvoiceType } from '@/domain/item/relevantFields';
import type { ItemFormOutput, ItemFormValues } from '@/domain/item/validation';
import { DEFAULT_LENGTH_UNIT, DEFAULT_WEIGHT_UNIT } from '@/domain/invoiceType/units';
import { useInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { useCurrencySymbol } from '@/state/currencyContext';
import { CurrencyIcon } from '@/components/shared/CurrencyIcon';
import { DictationButton } from '@/components/shared/dictation/DictationButton';
import { makeStyles, useTheme } from '@/theme/theme';

/** Matches the exact `useForm<ItemFormValues, unknown, ItemFormOutput>()` shape both screens use. */
type ItemFormControl = Control<ItemFormValues, unknown, ItemFormOutput>;

interface Props {
  control: ItemFormControl;
  errors: Record<string, { message?: string } | undefined>;
  /**
   * Set when this item is being created for a specific invoice (the
   * "+ Add item" catalog flow, via `CreateItemScreen`'s `defaultInvoiceTypeId`
   * param) — the item's Pricing Method can't be anything else, since §15
   * only lets an item onto an invoice that shares its pricing method, so it's
   * shown locked instead of as a choice. Absent (regular Create/Edit Item,
   * outside any invoice) leaves it a free editable dropdown.
   */
  lockedInvoiceTypeId?: InvoiceTypeId | null;
}

/** Matches the Stitch "Tax / VAT Rate" dropdown's fixed tiers — these presets write into the real `taxRate` field (see `TaxRateField`), they aren't decorative. */
const TAX_RATE_PRESETS: { value: string; label: string; exempt?: boolean }[] = [
  { value: '20', label: 'Standard 20%' },
  { value: '5', label: 'Reduced 5%' },
  { value: '0', label: 'Zero 0%' },
  // Stored as an explicit exempt flag (M-22) — not as "no rate", which would let the business default apply.
  { value: '', label: 'Exempt', exempt: true },
];

/**
 * The field set shared by Create Item and Edit Item — one implementation so
 * the two screens can never drift apart. Restyled into Stitch's card-based
 * "Item Identification" / "Pricing & Units" / "Pricing Method & Measurements"
 * / "Item Description" sections, but every field, `Controller`, and `testID`
 * below is unchanged from before the restyle — existing screen tests
 * (`CreateItemScreen.*.test.tsx`, `EditItemScreen.*.test.tsx`) assert on
 * `field-name`, `field-defaultPrice`, `field-sku`, `field-invoiceTypeId`
 * (+ its `-weight`/`-volume` chip variants), `field-weight`, `field-weightUnit`,
 * `field-length`, `field-width`, `field-height`, `field-lengthUnit` and must
 * keep working.
 *
 * Which of Billing Unit/Weight/Length/Width/Height/their unit dropdowns are
 * shown is driven by the selected Pricing Method (reusing
 * `relevantOptionalFieldsForInvoiceType`), and for "Custom" additionally by
 * the business's own custom field selection — e.g. Weight only shows the
 * Weight-unit dropdown (kg/g/lb/oz), never the generic Billing Unit one, and
 * vice versa for General/Quantity/Service. The price field's label follows
 * the method too (e.g. "Price per weight unit" for Weight) via
 * `getFieldLabel`, instead of a single generic "Default price" that doesn't
 * say what it's a price *of*.
 *
 * The Tax/VAT preset chips are a convenience that
 * writes straight into the real `taxRate` field (same one the freeform input
 * below it edits), matching Stitch's fixed-tier dropdown without faking a
 * separate concept.
 */
export function ItemFormFields({ control, errors, lockedInvoiceTypeId }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const invoiceTypeId = useWatch({ control, name: 'invoiceTypeId' });
  const priceMode = useWatch({ control, name: 'priceMode' });
  const { selection, load: loadInvoiceType } = useInvoiceTypeStore();

  useEffect(() => {
    loadInvoiceType();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const relevantFields = relevantOptionalFieldsForInvoiceType(
    invoiceTypeId,
    invoiceTypeId === 'custom' ? selection?.customFieldKeys : undefined,
  );
  const showUnit = relevantFields.includes('unit');

  // Clears a stale generic unit (e.g. "kg" left over from Weight) the moment
  // the Billing Unit field stops being relevant for the newly-picked Pricing
  // Method, so it can never be silently saved against the wrong method.
  const { field: unitField } = useController({ control, name: 'unit' });
  useEffect(() => {
    if (!showUnit && unitField.value) {
      unitField.onChange('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showUnit]);

  const hasMeasurementFields =
    relevantFields.includes('weight') ||
    relevantFields.includes('length') ||
    relevantFields.includes('width') ||
    relevantFields.includes('height');

  return (
    <>
      {/* SECTION 1: Item Identification & Details */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderLeft}>
            <View style={styles.cardIcon}>
              <Feather name="tag" size={16} color={colors.primary} />
            </View>
            <Text style={styles.cardTitle}>Item Identification</Text>
          </View>
          <Text style={styles.cardHeaderCaption}>Core Info</Text>
        </View>

        <Field name="name" label="Item Name *" control={control} errors={errors} placeholder="e.g. Oak Timber Batten 45x70mm" />

        <View style={styles.fieldGroup}>
          <Text style={styles.label}>SKU / Barcode</Text>
          <Controller
            control={control}
            name="sku"
            render={({ field: { value, onChange, onBlur } }) => (
              <FormField
                value={typeof value === 'string' ? value : ''}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="e.g. WOD-8821"
                error={errors.sku?.message}
                testID="field-sku"
                label=""
                accessibilityLabel="SKU"
              />
            )}
          />
        </View>
      </View>

      {/* SECTION 2: Pricing & Units */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderLeft}>
            <View style={styles.cardIcon}>
              <CurrencyIcon size={16} color={colors.primary} />
            </View>
            <Text style={styles.cardTitle}>Pricing &amp; Units</Text>
          </View>
        </View>

        <Controller
          control={control}
          name="priceMode"
          render={({ field: { value, onChange } }) => (
            <PriceModeToggle value={value === 'total' ? 'total' : 'unit'} onChange={onChange} testID="field-priceMode" />
          )}
        />

        {/* One price field for both modes (`defaultPrice`) — only its label changes, so the same testID/validation/column serve either. */}
        <PriceField
          name="defaultPrice"
          label={priceMode === 'total' ? 'Total Item Price *' : `${getFieldLabel(invoiceTypeId, 'unitPrice')} *`}
          control={control}
          errors={errors}
        />

        {showUnit && <SelectField name="unit" fieldKey="unit" control={control} />}

        <View style={styles.fieldGroup}>
          <Text style={styles.label} {...hiddenFromScreenReader}>
            Tax / VAT Rate
          </Text>
          <View style={styles.taxPresetRow}>
            {TAX_RATE_PRESETS.map((preset) => (
              <TaxPresetChip key={preset.label} preset={preset} control={control} />
            ))}
          </View>
          <TaxRateInput control={control} errors={errors} />
        </View>
      </View>

      {/* SECTION 3: Pricing Method (real "invoice type") & Extended Measurement */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderLeft}>
            <View style={styles.cardIcon}>
              <Feather name="sliders" size={16} color={colors.primary} />
            </View>
            <Text style={styles.cardTitle}>Pricing Method</Text>
          </View>
          {hasMeasurementFields && <Text style={styles.cardHeaderCaption}>Custom Calc</Text>}
        </View>

        {lockedInvoiceTypeId ? (
          <View style={styles.banner} testID="field-invoiceTypeId-readonly">
            <Feather name="maximize" size={18} color={colors.primary} />
            <View style={styles.bannerTextCol}>
              <Text style={styles.bannerLabel}>Locked to this invoice's pricing method</Text>
              <Text style={styles.bannerValue}>{getInvoiceTypeDefinition(lockedInvoiceTypeId).label}</Text>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.banner}>
              <Feather name="maximize" size={18} color={colors.primary} />
              <View style={styles.bannerTextCol}>
                <Text style={styles.bannerLabel}>Active Pricing Method</Text>
                <Text style={styles.bannerValue}>{getInvoiceTypeDefinition(invoiceTypeId).label}</Text>
              </View>
            </View>
            <Controller
              control={control}
              name="invoiceTypeId"
              render={({ field: { value, onChange } }) => (
                <OptionPicker
                  label="Change pricing method"
                  options={PRICING_METHOD_OPTIONS}
                  value={value}
                  onChange={onChange}
                  testID="field-invoiceTypeId"
                />
              )}
            />
          </>
        )}

        {relevantFields.includes('weight') && (
          <Field
            name="weight"
            label={`${getFieldLabel(invoiceTypeId, 'weight')} *`}
            control={control}
            errors={errors}
            keyboardType="decimal-pad"
          />
        )}
        {relevantFields.includes('weightUnit') && (
          <SelectField name="weightUnit" fieldKey="weightUnit" control={control} defaultUnit={DEFAULT_WEIGHT_UNIT} />
        )}
        {relevantFields.includes('length') && (
          <Field
            name="length"
            label={`${getFieldLabel(invoiceTypeId, 'length')} *`}
            control={control}
            errors={errors}
            keyboardType="decimal-pad"
          />
        )}
        {relevantFields.includes('width') && (
          <Field
            name="width"
            label={`${getFieldLabel(invoiceTypeId, 'width')} *`}
            control={control}
            errors={errors}
            keyboardType="decimal-pad"
          />
        )}
        {relevantFields.includes('height') && (
          <Field
            name="height"
            label={`${getFieldLabel(invoiceTypeId, 'height')} *`}
            control={control}
            errors={errors}
            keyboardType="decimal-pad"
          />
        )}
        {relevantFields.includes('lengthUnit') && (
          <SelectField name="lengthUnit" fieldKey="lengthUnit" control={control} defaultUnit={DEFAULT_LENGTH_UNIT} />
        )}
      </View>

      {/* SECTION 4: Item Description */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderLeft}>
            <View style={styles.cardIcon}>
              <Feather name="align-left" size={16} color={colors.primary} />
            </View>
            <Text style={styles.cardTitle}>Item Description</Text>
          </View>
          <View style={styles.cardHeaderRight}>
            <Text style={styles.cardHeaderCaption}>Optional</Text>
            <DescriptionDictationButton control={control} />
          </View>
        </View>
        <Field
          name="description"
          label=""
          accessibilityLabel="Item description, optional"
          control={control}
          errors={errors}
          multiline
          numberOfLines={3}
          placeholder="Detailed item specifications, warranty notes, or billing notes printed on customer invoices..."
        />
      </View>
    </>
  );
}

/** Mic button for the Item Description card header — appends dictated text through the description field's own `onChange`. */
function DescriptionDictationButton({ control }: { control: ItemFormControl }) {
  const {
    field: { value, onChange },
  } = useController({ control, name: 'description' });
  return (
    <DictationButton
      value={typeof value === 'string' ? value : String(value ?? '')}
      onChange={onChange}
      testID="field-description-dictate"
      accessibilityLabel="Dictate item description"
    />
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
  name: keyof ItemFormValues;
  label: string;
  control: ItemFormControl;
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

/** Same as `Field`, but overlays the business's own currency symbol to match Stitch's money input — used only for `defaultPrice`. */
function PriceField({
  name,
  label,
  control,
  errors,
}: {
  name: keyof ItemFormValues;
  label: string;
  control: ItemFormControl;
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
            <View style={styles.priceInputWrapper}>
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

/** One Tax/VAT preset chip — writes its value straight into the real `taxRate` field on press. */
function TaxPresetChip({
  preset,
  control,
}: {
  preset: { value: string; label: string; exempt?: boolean };
  control: ItemFormControl;
}) {
  const styles = useStyles();
  const { field } = useController({ control, name: 'taxRate' });
  const { field: exemptField } = useController({ control, name: 'taxExempt' });
  const isExempt = exemptField.value === true;
  const currentValue = typeof field.value === 'string' ? field.value : '';
  const selected = preset.exempt ? isExempt : !isExempt && currentValue === preset.value;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={preset.label}
      accessibilityState={{ selected }}
      onPress={() => {
        exemptField.onChange(!!preset.exempt);
        field.onChange(preset.value);
      }}
      style={({ pressed }) => [styles.taxChip, selected && styles.taxChipSelected, pressed && !selected && styles.pressed]}
    >
      <Text style={[styles.taxChipLabel, selected && styles.taxChipLabelSelected]}>{preset.label}</Text>
    </Pressable>
  );
}

/** The custom tax-rate input. Typing a rate means the item is no longer Exempt (M-22). */
function TaxRateInput({
  control,
  errors,
}: {
  control: ItemFormControl;
  errors: Record<string, { message?: string } | undefined>;
}) {
  const { field } = useController({ control, name: 'taxRate' });
  const { field: exemptField } = useController({ control, name: 'taxExempt' });
  return (
    <FormField
      label=""
      accessibilityLabel="Tax / VAT rate percent"
      value={typeof field.value === 'string' ? field.value : String(field.value ?? '')}
      onChangeText={(text) => {
        if (exemptField.value === true) exemptField.onChange(false);
        field.onChange(text);
      }}
      onBlur={field.onBlur}
      keyboardType="decimal-pad"
      placeholder={exemptField.value === true ? 'Exempt — no tax' : 'Custom rate (%)'}
      error={errors.taxRate?.message}
      testID="field-taxRate"
    />
  );
}

/**
 * A unit dropdown (generic/weight/dimension) for the item's own default
 * unit — its choices come straight from the field catalog. When `defaultUnit`
 * is given (weight/dimension only — the generic `unit` field has no natural
 * default), auto-fills it the moment this field becomes relevant (i.e. its
 * value is still blank, which is true for a brand-new item, or one that just
 * switched into a pricing method that needs a unit it didn't have before) so
 * the picker is never shown with nothing selected and the stored value
 * silently null.
 */
function SelectField({
  name,
  fieldKey,
  control,
  defaultUnit,
}: {
  name: keyof ItemFormValues;
  fieldKey: 'unit' | 'weightUnit' | 'lengthUnit';
  control: ItemFormControl;
  defaultUnit?: string;
}) {
  const definition = getFieldDefinition(fieldKey);
  const { field } = useController({ control, name });
  const value = typeof field.value === 'string' ? field.value : '';

  useEffect(() => {
    if (!value && defaultUnit) {
      field.onChange(defaultUnit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const kind: UnitFieldKind = fieldKey === 'unit' ? 'generic' : fieldKey === 'weightUnit' ? 'weight' : 'length';

  return (
    <UnitOptionPicker
      label={fieldKey === 'unit' ? 'Billing Unit' : definition.label}
      kind={kind}
      value={value}
      onChange={field.onChange}
      testID={`field-${name}`}
    />
  );
}

/** Fixed height of the price input, shared with the currency symbol overlay so the two stay aligned. */
const PRICE_INPUT_HEIGHT = 52;

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 14,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardHeaderCaption: { fontSize: 12, color: colors.textMuted },
  cardHeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  fieldGroup: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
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
    fontSize: 18,
    fontWeight: '700',
    color: colors.primary,
  },
  priceInputWrapper: { flex: 1 },
  priceInput: { height: PRICE_INPUT_HEIGHT, paddingVertical: 0, paddingLeft: 26, fontSize: 18, fontWeight: '700' },

  taxPresetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  taxChip: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  taxChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  taxChipLabel: { fontSize: 12, fontWeight: '600', color: colors.text },
  taxChipLabelSelected: { color: colors.primaryText },

  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  bannerTextCol: { flex: 1, gap: 1 },
  bannerLabel: { fontSize: 11, color: colors.textMuted },
  bannerValue: { fontSize: 14, fontWeight: '700', color: colors.text },
}));

import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Controller, useController, type Control } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { accessibleFieldName, FormField, hiddenFromScreenReader } from '@/components/businessCard/FormField';
import { DateField, parseIsoDateLocal } from '@/components/shared/DateField';
import { DictatableFormField } from '@/components/shared/dictation/DictatableFormField';
import { usePaymentMethodStyles } from '@/components/payment/PaymentListRow';
import { Glyph } from '@/components/shared/CurrencyIcon';
import { PAYMENT_METHOD_LABELS, PAYMENT_METHOD_OPTIONS, type PaymentMethod } from '@/domain/payment/types';
import {
  amountExceedsBalanceMessage,
  amountTextExceedsBalance,
  type PaymentFormOutput,
  type PaymentFormValues,
} from '@/domain/payment/validation';
import { useCurrencySymbol } from '@/state/currencyContext';
import { MIN_TOUCH_TARGET } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

/** Matches the exact `useForm<PaymentFormValues, unknown, PaymentFormOutput>()` shape both screens use. */
type PaymentFormControl = Control<PaymentFormValues, unknown, PaymentFormOutput>;

/** Fixed height of the amount input, shared with the currency symbol overlay so the two stay aligned. */
const PRICE_INPUT_HEIGHT = 56;

interface Props {
  control: PaymentFormControl;
  errors: Record<string, { message?: string } | undefined>;
  /** The invoice's own issue date (`YYYY-MM-DD`) — a payment can't be dated before it, so it's also the calendar's lower bound (see `paymentFormSchemaWithMinDate`). */
  minPaymentDate?: string | null;
  /**
   * When provided, shows a "Pay in Full" preset chip above the amount field
   * that fills in the invoice's full remaining balance and today's date in
   * one tap (Record Payment only — Edit Payment doesn't pass this).
   */
  onFullPay?: () => void;
  /** When provided (alongside `onFullPay`), shows a "50%" preset chip that fills in half the remaining balance. Record Payment only. */
  onHalfPay?: () => void;
  /**
   * The most this payment's amount can be. An amount above it stays in the
   * field exactly as entered and shows an inline error; submission is blocked
   * by `paymentFormSchemaWithMinDate`'s `maxAmount` refine. `undefined`/`null`
   * (invoice not loaded yet) applies no cap.
   */
  maxAmount?: number | null;
}

/**
 * The field set shared by Record Payment and Edit Payment — one
 * implementation so the two screens can never drift apart. Same pattern as
 * `components/customer/CustomerFormFields.tsx`. `invoiceId` is deliberately
 * not a field here — it's fixed by the screen's route param, never
 * user-editable (see the doc comment on `PaymentUpdateInput`).
 *
 * Restyled into Stitch's card sections — "Amount Received" (money input +
 * real preset chips), "Payment Method" (an icon grid reusing
 * `PaymentListRow`'s real `METHOD_STYLE` mapping), and a Date/Reference/
 * Notes card. Every existing `Controller`/`testID` is unchanged, since both
 * screens' tests assert on `field-amount`, `field-paymentDate`,
 * `field-method`, `field-reference`, `field-notes`, `full-pay-button`
 * directly.
 */
export function PaymentFormFields({ control, errors, minPaymentDate, onFullPay, onHalfPay, maxAmount }: Props) {
  const styles = useStyles();
  return (
    <>
      {/* Amount Received */}
      <View style={styles.card}>
        <PriceField name="amount" label="Amount Received *" control={control} errors={errors} maxAmount={maxAmount} />
        {!!onFullPay && (
          <View style={styles.presetRow}>
            <Pressable
              accessibilityRole="button"
              testID="full-pay-button"
              onPress={onFullPay}
              style={({ pressed }) => [styles.presetChip, styles.presetChipPrimary, pressed && styles.pressed]}
            >
              <Text style={styles.presetChipPrimaryText}>Pay in Full</Text>
            </Pressable>
            {!!onHalfPay && (
              <Pressable
                accessibilityRole="button"
                testID="half-pay-button"
                onPress={onHalfPay}
                style={({ pressed }) => [styles.presetChip, pressed && styles.pressed]}
              >
                <Text style={styles.presetChipText}>50%</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {/* Payment Method */}
      <View style={styles.card}>
        <Text style={styles.label}>Payment Method *</Text>
        <MethodField control={control} />
      </View>

      {/* Date, Reference & Notes */}
      <View style={styles.card}>
        <Controller
          control={control}
          name="paymentDate"
          render={({ field: { value, onChange, onBlur } }) => (
            <DateField
              label="Payment Date *"
              value={typeof value === 'string' ? value : ''}
              onChange={onChange}
              onBlur={onBlur}
              error={errors.paymentDate?.message}
              minimumDate={minPaymentDate ? parseIsoDateLocal(minPaymentDate) : null}
              // DateField's default maximum is today: a payment can't be dated in the future (M-14).
              testID="field-paymentDate"
            />
          )}
        />
        <Field name="reference" label="Reference / Transaction ID" control={control} errors={errors} placeholder="e.g. BACS-98421 or Cheque #" />
        <Field name="notes" label="Internal Notes" control={control} errors={errors} multiline dictation placeholder="Remittance info, e.g. Paid via HSBC business banking" />
      </View>
    </>
  );
}

/** Icon-grid method picker — same real `PAYMENT_METHOD_OPTIONS`/`METHOD_STYLE` used everywhere else, just a grid instead of text chips to match Stitch. */
function MethodField({ control }: { control: PaymentFormControl }) {
  const METHOD_STYLE = usePaymentMethodStyles();
  const { colors } = useTheme();
  const styles = useStyles();
  const { field } = useController({ control, name: 'method' });
  const value = field.value as PaymentMethod;
  return (
    <View style={styles.methodGrid} testID="field-method">
      {PAYMENT_METHOD_OPTIONS.map((option) => {
        const selected = value === option.value;
        const style = METHOD_STYLE[option.value as PaymentMethod];
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={PAYMENT_METHOD_LABELS[option.value as PaymentMethod]}
            accessibilityState={{ selected }}
            testID={`field-method-${option.value}`}
            onPress={() => field.onChange(option.value)}
            style={[styles.methodButton, selected && { backgroundColor: style.bg }]}
          >
            <Glyph name={style.icon} size={20} color={selected ? style.fg : colors.textMuted} />
            <Text style={[styles.methodLabel, selected && { color: style.fg, fontWeight: '700' }]} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Money-prefixed variant of `Field`, matching `ItemFormFields`/`InvoiceLineFormFields`'s `PriceField` pattern — used only for `amount`. */
function PriceField({
  name,
  label,
  control,
  errors,
  maxAmount,
}: {
  name: keyof PaymentFormValues;
  label: string;
  control: PaymentFormControl;
  errors: Record<string, { message?: string } | undefined>;
  maxAmount?: number | null;
}) {
  const styles = useStyles();
  const currencySymbol = useCurrencySymbol();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => {
        // The field always keeps exactly what was typed or pasted — an amount
        // above `maxAmount` (the invoice's available balance) is flagged live
        // with the same message `paymentFormSchemaWithMinDate`'s refine uses,
        // and that refine blocks submission. Never drop keystrokes here: doing
        // so silently turned "150" into "15" (BUG-03).
        const text = typeof value === 'string' ? value : String(value ?? '');
        const liveError =
          maxAmount != null && amountTextExceedsBalance(text, maxAmount) ? amountExceedsBalanceMessage(maxAmount) : undefined;
        return (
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
                  value={text}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                  error={errors[name]?.message ?? liveError}
                  testID={`field-${name}`}
                  style={styles.priceInput}
                />
              </View>
            </View>
          </View>
        );
      }}
    />
  );
}

/** Local helper to cut down on per-field Controller boilerplate above. */
function Field({
  name,
  label,
  control,
  errors,
  dictation = false,
  ...inputProps
}: {
  name: keyof PaymentFormValues;
  label: string;
  control: PaymentFormControl;
  errors: Record<string, { message?: string } | undefined>;
  /** Show a mic beside the label that appends dictated text through the same `onChange`. */
  dictation?: boolean;
} & React.ComponentProps<typeof FormField>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => {
        const fieldProps = {
          ...inputProps,
          label,
          value: typeof value === 'string' ? value : String(value ?? ''),
          onChangeText: onChange,
          onBlur,
          error: errors[name]?.message,
          testID: `field-${name}`,
        };
        return dictation ? <DictatableFormField {...fieldProps} /> : <FormField {...fieldProps} />;
      }}
    />
  );
}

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
  pressed: { opacity: 0.75 },
  fieldGroup: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },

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
    fontSize: 22,
    fontWeight: '700',
    color: colors.primary,
  },
  priceInputWrapper: { flex: 1 },
  priceInput: { height: PRICE_INPUT_HEIGHT, paddingVertical: 0, paddingLeft: 30, fontSize: 22, fontWeight: '700' },

  presetRow: { flexDirection: 'row', gap: 8 },
  presetChip: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.background,
  },
  presetChipPrimary: { backgroundColor: colors.primary },
  presetChipText: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  presetChipPrimaryText: { fontSize: 12, fontWeight: '700', color: colors.primaryText },

  methodGrid: { flexDirection: 'row', gap: 8 },
  methodButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  methodLabel: { fontSize: 10, fontWeight: '600', color: colors.textMuted },
}));

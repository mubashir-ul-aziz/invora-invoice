import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { CurrencyField } from '@/components/business/CurrencyField';
import { OptionPicker } from '@/components/business/OptionPicker';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { FormField } from '@/components/businessCard/FormField';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { TemplatePreview } from '@/components/settings/TemplateCard';
import { formValuesToSettingsInput, settingsToFormDefaults } from '@/domain/business/formMapping';
import {
  previewNextInvoiceNumber,
  INVOICE_TEMPLATE_OPTIONS,
  INVOICE_TYPE_OPTIONS,
  PAYMENT_TERMS_OPTIONS,
  type InvoiceTemplate,
} from '@/domain/business/types';
import {
  invoiceSettingsFormSchema,
  type InvoiceSettingsFormOutput,
  type InvoiceSettingsFormValues,
} from '@/domain/business/validation';
import { PDF_PAGE_SIZE_OPTIONS } from '@/domain/pdf/pageSize';
import type { RootStackParamList } from '@/navigation/types';
import { useInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { toast } from '@/state/toastStore';
import { CurrencyIcon } from '@/components/shared/CurrencyIcon';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'InvoiceSettings'>;

/**
 * Invoice Settings, restyled to match the Stitch design's card sections —
 * Numbering & Identifiers, Default Invoice Line Type, Payment & Terms,
 * Invoice Template. Every existing field/testID is unchanged.
 *
 * The Stitch mock's "Next Sequence" is shown as an editable number input —
 * this app's real invoice sequence is reserved and advanced exclusively by
 * `BusinessRepository.reserveNextInvoiceNumber()` at invoice-creation time,
 * so it stays the existing read-only display, not a new editable field
 * (unchanged behavior, just restyled to look like the rest of the card).
 * The Invoice Template card reuses `TemplatePreview` —
 * the same real per-template swatch the dedicated Invoice Templates screen
 * uses — instead of a generic chip row. Per this app's existing "two entry
 * points, one source of truth" design (documented in-code and in
 * `IMPLEMENTATION_STATUS.md`), this screen's template/pricing-method
 * pickers intentionally stay independent from the dedicated Invoice
 * Templates/Invoice Type Selection screens — no link was added between
 * them, matching existing behavior.
 */
export function InvoiceSettingsScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { settings, status, save } = useInvoiceSettingsStore();

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<InvoiceSettingsFormValues, unknown, InvoiceSettingsFormOutput>({
    resolver: zodResolver(invoiceSettingsFormSchema),
    defaultValues: settingsToFormDefaults(settings),
  });

  // Re-seed the form once settings finish loading (defaultValues above only
  // apply on first mount).
  useEffect(() => {
    if (status === 'ready') {
      reset(settingsToFormDefaults(settings));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await save(formValuesToSettingsInput(values));
      toast.success('Invoice settings saved');
      navigation.goBack();
    } catch {
      toast.error({ title: "Couldn't save", message: 'Your invoice settings could not be saved. Please try again.' });
    }
  });

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="invoice-settings-screen"
      footer={
        <BottomActionBar
          primary={{
            label: isSubmitting || status === 'saving' ? 'Saving…' : 'Save Invoice Settings',
            icon: 'save',
            onPress: onSubmit,
            disabled: isSubmitting || status === 'saving',
            testID: 'save-invoice-settings',
          }}
        />
      }
    >
      {/* Numbering & Identifiers */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="hash" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Numbering &amp; Identifiers</Text>
        </View>
        <View style={styles.twoCol}>
          <View style={styles.colHalf}>
            <Controller
              control={control}
              name="invoicePrefix"
              render={({ field: { value, onChange, onBlur } }) => (
                <FormField
                  label="Prefix"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.invoicePrefix?.message}
                  testID="field-invoicePrefix"
                />
              )}
            />
          </View>
          <View style={styles.colHalf}>
            {/*
              Read-only, not an editable input: the invoice sequence is reserved
              and advanced exclusively by `BusinessRepository.reserveNextInvoiceNumber()`
              at invoice-creation time — nothing in the app is allowed to change it
              by hand, so this is shown for visibility only, not as a form field.
            */}
            <Text style={styles.label}>Next Sequence</Text>
            <View style={styles.readOnlyBox}>
              <Text style={styles.readOnlyBoxText}>{settings?.nextInvoiceNumber ?? 1}</Text>
            </View>
          </View>
        </View>
        <View style={styles.previewBanner}>
          <Feather name="info" size={16} color={colors.primary} />
          <View style={styles.flexShrink}>
            <Text style={styles.previewLabel}>Preview Reference</Text>
            <Text style={styles.previewValue} testID="field-nextInvoiceNumber">
              Next invoice:{' '}
              {previewNextInvoiceNumber(settings?.invoicePrefix ?? 'INV-', settings?.nextInvoiceNumber ?? 1)}
            </Text>
          </View>
        </View>
        <Controller
          control={control}
          name="currency"
          render={({ field: { value, onChange } }) => (
            <CurrencyField
              label="Currency"
              value={value}
              onChange={onChange}
              error={errors.currency?.message}
              testID="field-currency"
            />
          )}
        />
      </View>

      {/* Default Invoice Line Type (Pricing Method) */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="columns" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Default Invoice Line Type</Text>
        </View>
        <Text style={styles.cardCaption}>
          Determines default column calculation fields on newly created invoice line items.
        </Text>
        <Controller
          control={control}
          name="invoiceType"
          render={({ field: { value, onChange } }) => (
            <OptionPicker
              label="Pricing Method"
              options={INVOICE_TYPE_OPTIONS}
              value={value}
              onChange={onChange}
              testID="field-invoiceType"
            />
          )}
        />
        <Text style={styles.hint}>
          Picking which fields appear on each invoice line — including building your own "Custom"
          field set — now lives on its own screen.
        </Text>
        <ActionButton
          label="Configure invoice fields"
          icon="sliders"
          onPress={() => navigation.navigate('InvoiceTypeSelection')}
          testID="action-configure-invoice-fields"
        />
      </View>

      {/* Payment & Terms */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <CurrencyIcon size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Payment &amp; Terms</Text>
        </View>
        <Controller
          control={control}
          name="defaultTaxRate"
          render={({ field: { value, onChange, onBlur } }) => (
            <FormField
              label="Default tax rate (%)"
              value={typeof value === 'string' ? value : value == null ? '' : String(value)}
              onChangeText={onChange}
              onBlur={onBlur}
              keyboardType="decimal-pad"
              placeholder="No default"
              error={errors.defaultTaxRate?.message}
              testID="field-defaultTaxRate"
            />
          )}
        />
        <Controller
          control={control}
          name="defaultPaymentTermsDays"
          render={({ field: { value, onChange } }) => (
            <OptionPicker
              label="Default Due Date Rules"
              options={PAYMENT_TERMS_OPTIONS}
              value={value}
              onChange={onChange}
              testID="field-defaultPaymentTermsDays"
            />
          )}
        />
      </View>

      {/* Invoice Template */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Feather name="layers" size={16} color={colors.primary} />
          <Text style={styles.cardTitle}>Invoice Template</Text>
        </View>
        <Controller
          control={control}
          name="defaultInvoiceTemplate"
          render={({ field: { value, onChange } }) => (
            <View style={styles.templateGrid} testID="field-defaultInvoiceTemplate">
              {INVOICE_TEMPLATE_OPTIONS.map((option) => {
                const selected = value === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected }}
                    testID={`field-defaultInvoiceTemplate-${option.value}`}
                    onPress={() => onChange(option.value)}
                    style={[styles.templateCard, selected && styles.templateCardSelected]}
                  >
                    {selected && (
                      <View style={styles.templateCheck}>
                        <Feather name="check" size={11} color={colors.primaryText} />
                      </View>
                    )}
                    <TemplatePreview template={option.value as InvoiceTemplate} />
                    <Text style={[styles.templateLabel, selected && styles.templateLabelSelected]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        />
        {/* M-23 — A4 or US Letter; Automatic picks Letter in Letter regions and A4 elsewhere. */}
        <Controller
          control={control}
          name="pdfPageSize"
          render={({ field: { value, onChange } }) => (
            <OptionPicker
              label="Paper size"
              options={PDF_PAGE_SIZE_OPTIONS}
              value={value ?? null}
              onChange={onChange}
              testID="field-pdfPageSize"
            />
          )}
        />
      </View>
    </KeyboardAvoidingScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  flexShrink: { flexShrink: 1, minWidth: 0 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardCaption: { fontSize: 12, color: colors.textMuted, marginTop: -4 },

  twoCol: { flexDirection: 'row', gap: 10 },
  colHalf: { flex: 1, minWidth: 0, gap: 6 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text },
  readOnlyBox: { height: 44, borderRadius: 10, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  readOnlyBoxText: { fontSize: 15, fontWeight: '700', color: colors.textMuted },

  previewBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: colors.background, borderRadius: 12, padding: 12 },
  previewLabel: { fontSize: 11, color: colors.textMuted },
  previewValue: { fontSize: 13, fontWeight: '700', color: colors.primary, marginTop: 2 },

  hint: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },

  templateGrid: { flexDirection: 'row', gap: 8 },
  templateCard: { flex: 1, backgroundColor: colors.background, borderRadius: 14, padding: 8, gap: 6 },
  templateCardSelected: { borderWidth: 2, borderColor: colors.primary },
  templateCheck: {
    position: 'absolute',
    top: -6,
    right: -6,
    zIndex: 1,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateLabel: { fontSize: 12, fontWeight: '600', color: colors.text, textAlign: 'center' },
  templateLabelSelected: { color: colors.primary },
}));

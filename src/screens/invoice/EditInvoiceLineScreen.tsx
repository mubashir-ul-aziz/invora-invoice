import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { InvoiceLineFormFields } from '@/components/invoice/InvoiceLineFormFields';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import {
  formValuesToInvoiceLineInput,
  invoiceLineToFormDefaults,
  newInvoiceLineFormDefaults,
} from '@/domain/invoice/formMapping';
import { blankInvoiceLine } from '@/domain/invoice/snapshot';
import {
  invoiceLineFormSchemaForPricingMethod,
  type InvoiceLineFormOutput,
  type InvoiceLineFormValues,
} from '@/domain/invoice/validation';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { draftCustomFieldKeys, resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { RootStackParamList } from '@/navigation/types';
import { InvoiceCurrencyProvider } from '@/state/currencyContext';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { useInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { useInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'EditInvoiceLine'>;

/**
 * Add ("+ Add custom line" / fine-tuning after picking a catalog item) or
 * edit (tapping an existing row) one invoice line. `lineIndex: null` means
 * "adding" — one screen for both, mirroring `CreateItemScreen`/`EditItemScreen`
 * sharing `ItemFormFields`, just collapsed into a single component here since
 * the two flows differ only in whether an existing line is preloaded.
 *
 * Every line on an invoice must share the invoice's own Pricing Method
 * (`assertLinesMatchPricingMethod`), so the Pricing Method field
 * `InvoiceLineFormFields` renders is only ever editable for a brand-new
 * ("+ Add custom line") line on an invoice that has no items yet — that's
 * the one moment picking a different method can't orphan anything. This
 * outer component only owns that choice; `InvoiceLineFormInner` is remounted
 * (via the `key`) whenever it changes so the form's validation schema and
 * default values are rebuilt from scratch for the newly-picked method,
 * instead of trying to reactively patch a `useForm` already in flight.
 */
export function EditInvoiceLineScreen({ navigation, route }: Props) {
  const styles = useStyles();
  const { lineIndex } = route.params;
  const draft = useInvoiceDraftStore();
  const { selection, load: loadInvoiceType } = useInvoiceTypeStore();
  const { settings: invoiceSettings, status: settingsStatus, load: loadInvoiceSettings } = useInvoiceSettingsStore();

  useEffect(() => {
    loadInvoiceType();
    loadInvoiceSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canEditPricingMethod = lineIndex == null && draft.items.length === 0;
  const [pricingMethodId, setPricingMethodId] = useState<InvoiceTypeId>(draft.invoiceTypeId);
  const effectivePricingMethodId = canEditPricingMethod ? pricingMethodId : draft.invoiceTypeId;

  // The form reads its defaults once on mount, so a new line has to wait for the default tax rate.
  if (settingsStatus === 'idle' || (settingsStatus === 'loading' && !invoiceSettings)) {
    return <View style={styles.loading} testID="invoice-line-loading" />;
  }

  return (
    <InvoiceCurrencyProvider currency={draft.currency}>
      <InvoiceLineFormInner
        key={effectivePricingMethodId}
        navigation={navigation}
        lineIndex={lineIndex}
        pricingMethodId={effectivePricingMethodId}
        canEditPricingMethod={canEditPricingMethod}
        onChangePricingMethod={setPricingMethodId}
        customFieldKeys={draftCustomFieldKeys(draft, selection)}
        defaultTaxRate={invoiceSettings?.defaultTaxRate ?? null}
      />
    </InvoiceCurrencyProvider>
  );
}

function InvoiceLineFormInner({
  navigation,
  lineIndex,
  pricingMethodId,
  canEditPricingMethod,
  onChangePricingMethod,
  customFieldKeys,
  defaultTaxRate,
}: {
  navigation: Props['navigation'];
  lineIndex: number | null;
  pricingMethodId: InvoiceTypeId;
  canEditPricingMethod: boolean;
  onChangePricingMethod: (invoiceTypeId: InvoiceTypeId) => void;
  customFieldKeys: FieldKey[];
  defaultTaxRate: number | null;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const draft = useInvoiceDraftStore();
  const fieldConfig = resolveInvoiceFieldConfig({ invoiceTypeId: pricingMethodId, customFieldKeys });

  const existingLine = lineIndex != null ? draft.items[lineIndex] : null;
  const itemId = existingLine?.itemId ?? null;

  const {
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<InvoiceLineFormValues, unknown, InvoiceLineFormOutput>({
    resolver: zodResolver(invoiceLineFormSchemaForPricingMethod(pricingMethodId, fieldConfig)),
    defaultValues: existingLine
      ? invoiceLineToFormDefaults(existingLine)
      : newInvoiceLineFormDefaults(blankInvoiceLine(fieldConfig, defaultTaxRate)),
  });

  const onSubmit = handleSubmit((values) => {
    const input = formValuesToInvoiceLineInput(values, itemId, fieldConfig);
    if (canEditPricingMethod && pricingMethodId !== draft.invoiceTypeId) {
      // Safe without the usual `canSafelyConvertPricingMethod` dance — the
      // invoice has no items yet (that's what makes `canEditPricingMethod`
      // true), so there's nothing existing to reconcile or clear.
      draft.setInvoiceType(pricingMethodId);
    }
    if (lineIndex != null) {
      draft.updateLine(lineIndex, input);
      toast.success('Line item updated');
    } else {
      draft.addLine(input);
      toast.success('Line item added');
    }
    navigation.goBack();
  });

  const handleRemove = () => {
    if (lineIndex == null) {
      return;
    }
    Alert.alert('Remove line', 'Remove this line item?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          draft.removeLine(lineIndex);
          toast.success('Line item removed');
          navigation.goBack();
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="edit-invoice-line-screen"
      footer={
        <BottomActionBar
          secondary={
            lineIndex != null
              ? {
                  label: 'Delete Line',
                  accessibilityLabel: 'Delete line item',
                  icon: 'trash-2',
                  tone: 'danger',
                  onPress: handleRemove,
                  testID: 'remove-invoice-line',
                }
              : undefined
          }
          primary={{
            label: isSubmitting ? 'Saving…' : 'Save Line Item',
            icon: 'check',
            onPress: onSubmit,
            disabled: isSubmitting,
            testID: 'save-invoice-line',
          }}
        />
      }
    >
      {/* Decorative sheet handle + title, matching the Stitch "Edit Line Item" bottom-sheet look inside this pushed screen. */}
      <View style={styles.sheetHeader}>
        <View style={styles.grabHandle} />
        <View style={styles.sheetTitleRow}>
          <Feather name="edit-3" size={20} color={colors.primary} />
          <Text style={styles.sheetTitle}>{lineIndex != null ? 'Edit Line Item' : 'Add Line Item'}</Text>
        </View>
      </View>

      <InvoiceLineFormFields
        control={control}
        errors={errors}
        fieldConfig={fieldConfig}
        pricingMethodEditable={canEditPricingMethod}
        onPricingMethodChange={onChangePricingMethod}
      />

    </KeyboardAvoidingScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },

  sheetHeader: { alignItems: 'center', gap: 10, paddingBottom: 2 },
  grabHandle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border },
  sheetTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
}));

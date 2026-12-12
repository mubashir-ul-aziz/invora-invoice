import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ItemFormFields } from '@/components/item/ItemFormFields';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { formValuesToItemInput, itemToFormDefaults } from '@/domain/item/formMapping';
import { itemFormSchema, type ItemFormOutput, type ItemFormValues } from '@/domain/item/validation';
import type { RootStackParamList } from '@/navigation/types';
import { useInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { useItemStore } from '@/state/itemStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'CreateItem'>;

/**
 * Create Item screen, restyled to match the Stitch "Create Item" design: a
 * Catalog Management context header, Item Identification / Pricing & Units /
 * Pricing Method / Item Description cards (all in `ItemFormFields`), and a
 * fixed Cancel/Save Item bottom action bar.
 *
 * When opened with `route.params.onCreated` (the "add item while creating an
 * invoice" flow — see `navigation/types.ts`), the newly created item is
 * handed back to the caller instead of the screen just closing on its own.
 */
export function CreateItemScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { create } = useItemStore();
  const onCreated = route.params?.onCreated;
  const defaultInvoiceTypeId = route.params?.defaultInvoiceTypeId;
  const { settings: invoiceSettings, status: settingsStatus, load: loadSettings } = useInvoiceSettingsStore();
  const defaultTaxRate = invoiceSettings?.defaultTaxRate ?? null;

  const {
    control,
    handleSubmit,
    getFieldState,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ItemFormValues, unknown, ItemFormOutput>({
    resolver: zodResolver(itemFormSchema),
    defaultValues: {
      // A new item starts with the business's default tax rate (M-22).
      ...itemToFormDefaults(null, defaultTaxRate),
      ...(defaultInvoiceTypeId ? { invoiceTypeId: defaultInvoiceTypeId } : {}),
    },
  });

  // Settings may still be loading when the form mounts: fill the default tax in once they arrive, unless the user
  // has already chosen a rate or Exempt.
  useEffect(() => {
    if (settingsStatus === 'idle') {
      void loadSettings();
    }
  }, [settingsStatus, loadSettings]);
  useEffect(() => {
    if (defaultTaxRate != null && !getFieldState('taxRate').isDirty && !getFieldState('taxExempt').isDirty) {
      setValue('taxRate', String(defaultTaxRate));
    }
  }, [defaultTaxRate, getFieldState, setValue]);

  // `disabled: isSubmitting` only applies after a re-render, so two taps in
  // the same frame would both submit — creating the item (and, from an
  // invoice, its line) twice. This guard is synchronous (BUG-11).
  const savingRef = useRef(false);

  const onSubmit = handleSubmit(async (values) => {
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    try {
      const created = await create(formValuesToItemInput(values));
      toast.success(`Item "${created.name}" created`);
      // Close this form *before* handing the item back: the callback (the
      // invoice flow's item picker) closes the picker itself, which only
      // lands on the invoice's Items step once this form is gone (BUG-11).
      navigation.goBack();
      onCreated?.(created);
    } catch {
      savingRef.current = false;
      toast.error({ title: "Couldn't save", message: 'This item could not be created. Please try again.' });
    }
  });

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="create-item-screen"
      footer={
        <BottomActionBar
          secondary={{ label: 'Cancel', onPress: () => navigation.goBack(), testID: 'action-cancel' }}
          primary={{
            label: isSubmitting ? 'Saving…' : 'Save Item',
            accessibilityLabel: 'Save Item',
            icon: 'check',
            onPress: onSubmit,
            disabled: isSubmitting,
            testID: 'save-item',
          }}
        />
      }
    >
      {/* Context header card */}
      <View style={styles.contextCard}>
        <View style={styles.contextLeft}>
          <View style={styles.contextIcon}>
            <Feather name="package" size={20} color={colors.primary} />
          </View>
          <View>
            <Text style={styles.contextEyebrow}>Catalog Management</Text>
            <Text style={styles.contextTitle}>Add New Catalog Item</Text>
          </View>
        </View>
        <View style={styles.stepBadge}>
          <Text style={styles.stepBadgeText}>Step 1 of 1</Text>
        </View>
      </View>

      <ItemFormFields control={control} errors={errors} lockedInvoiceTypeId={defaultInvoiceTypeId ?? null} />
    </KeyboardAvoidingScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },

  contextCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  contextLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 1 },
  contextIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contextEyebrow: { fontSize: 10, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.5, textTransform: 'uppercase' },
  contextTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 2 },
  stepBadge: { backgroundColor: colors.background, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  stepBadgeText: { fontSize: 11, color: colors.textMuted, fontWeight: '600' },
}));

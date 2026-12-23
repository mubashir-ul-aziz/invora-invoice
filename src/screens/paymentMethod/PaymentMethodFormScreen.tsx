import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { OptionPicker } from '@/components/business/OptionPicker';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { FormField } from '@/components/businessCard/FormField';
import { FieldToggleRow } from '@/components/invoiceType/FieldToggleRow';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { useContextualMenu } from '@/components/shared/ContextualMenu';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { ActivePaymentMethodLimitError, BusinessNotSetUpError } from '@/data/paymentMethod/PaymentMethodRepository';
import {
  activeSwitchBlockedReason,
  getPaymentMethodType,
  MAX_ACTIVE_PAYMENT_METHODS,
  PAYMENT_METHOD_LIMITS,
  PAYMENT_METHOD_TYPES,
  type PaymentMethodType,
} from '@/domain/paymentMethod/types';
import {
  looksLikeEmail,
  paymentMethodFormSchema,
  paymentMethodFormToInput,
  paymentMethodToFormDefaults,
  type PaymentMethodFormOutput,
  type PaymentMethodFormValues,
} from '@/domain/paymentMethod/validation';
import type { RootStackParamList } from '@/navigation/types';
import { usePaymentMethodStore } from '@/state/paymentMethodStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'PaymentMethodForm'>;

const TYPE_OPTIONS = PAYMENT_METHOD_TYPES.map((def) => ({ value: def.value, label: def.label }));

/**
 * Add or edit one payment method. Every type has the same fields; the type picker only changes their labels and
 * hints ("Account Number" for a bank, "Wallet Number" for a mobile wallet, "PayPal Email" for PayPal). Numbers are
 * saved exactly as typed, only trimmed. Delete is in the header's ☰ menu, behind a confirmation.
 */
export function PaymentMethodFormScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const methodId = route?.params?.methodId;
  const isEdit = !!methodId;
  const store = usePaymentMethodStore();
  const method = isEdit ? (store.methods.find((m) => m.id === methodId) ?? null) : null;
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (isEdit && store.status !== 'ready') {
      void store.load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PaymentMethodFormValues, unknown, PaymentMethodFormOutput>({
    resolver: zodResolver(paymentMethodFormSchema),
    defaultValues: paymentMethodToFormDefaults(method),
  });

  // Seeds the form once the method has loaded (defaultValues only apply on first mount).
  useEffect(() => {
    if (method) {
      reset(paymentMethodToFormDefaults(method));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method?.id]);

  const type = useWatch({ control, name: 'type' }) as PaymentMethodType;
  const accountId = useWatch({ control, name: 'accountId' });
  const showOnInvoice = useWatch({ control, name: 'showOnInvoice' });
  const activeBlockedReason = activeSwitchBlockedReason(store.methods, methodId ?? null, !!showOnInvoice);
  const typeDef = getPaymentMethodType(type);
  const paypalEmailWarning =
    type === 'paypal' && typeof accountId === 'string' && accountId.trim() !== '' && !looksLikeEmail(accountId)
      ? "This doesn't look like an email address. PayPal payments usually go to an email."
      : null;

  const onSubmit = handleSubmit(async (values) => {
    try {
      const input = paymentMethodFormToInput(values);
      if (methodId) {
        await store.update(methodId, input);
        toast.success('Payment method updated');
      } else {
        await store.create(input);
        toast.success('Payment method added');
      }
      navigation.goBack();
    } catch (error) {
      if (error instanceof BusinessNotSetUpError) {
        toast.error({ title: 'Add your business first', message: error.message });
        return;
      }
      if (error instanceof ActivePaymentMethodLimitError) {
        toast.error({ title: "Couldn't save", message: error.message });
        return;
      }
      toast.error({ title: "Couldn't save", message: 'This payment method could not be saved. Please try again.' });
    }
  });

  const handleDelete = async () => {
    if (!methodId) return;
    setDeleteModalVisible(false);
    setDeleting(true);
    try {
      await store.remove(methodId);
      toast.success('Payment method deleted');
      navigation.goBack();
    } catch {
      setDeleting(false);
      toast.error({ title: "Couldn't delete", message: 'This payment method could not be deleted. Please try again.' });
    }
  };

  useContextualMenu(
    navigation,
    method
      ? [
          {
            key: 'delete',
            label: deleting ? 'Deleting…' : 'Delete Payment Method',
            icon: 'trash-2',
            onPress: () => setDeleteModalVisible(true),
            destructive: true,
            disabled: deleting || isSubmitting,
            testID: 'action-delete-payment-method',
          },
        ]
      : [],
  );

  if (isEdit && !method) {
    return (
      <View style={styles.centered} testID="payment-method-form-missing">
        {store.status === 'loading' || store.status === 'idle' ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <>
            <Text style={styles.errorText}>This payment method no longer exists.</Text>
            <ActionButton label="Go back" onPress={() => navigation.goBack()} />
          </>
        )}
      </View>
    );
  }

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="payment-method-form-screen"
      footer={
        <BottomActionBar
          primary={{
            label: isSubmitting ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Payment Method',
            accessibilityLabel: isEdit ? 'Save Changes' : 'Add Payment Method',
            icon: 'check',
            onPress: onSubmit,
            disabled: isSubmitting || deleting,
            testID: 'save-payment-method',
          }}
        />
      }
    >
      <View style={styles.card}>
        <Controller
          control={control}
          name="type"
          render={({ field: { value, onChange } }) => (
            <OptionPicker label="Type" options={TYPE_OPTIONS} value={value} onChange={onChange} testID="field-type" />
          )}
        />
        <Field
          name="providerName"
          label="Provider Name *"
          control={control}
          errors={errors}
          maxLength={PAYMENT_METHOD_LIMITS.providerName}
          placeholder={typeDef.providerPlaceholder}
        />
        <Field
          name="accountHolder"
          label="Account Holder Name"
          control={control}
          errors={errors}
          maxLength={PAYMENT_METHOD_LIMITS.accountHolder}
          placeholder="e.g. Acme Tiles"
        />
        <Field
          name="accountId"
          label={type === 'link' ? typeDef.accountIdLabel : `${typeDef.accountIdLabel} *`}
          control={control}
          errors={errors}
          maxLength={PAYMENT_METHOD_LIMITS.accountId}
          placeholder={typeDef.accountIdPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={type === 'paypal' ? 'email-address' : type === 'wallet' ? 'phone-pad' : 'default'}
        />
        {!!paypalEmailWarning && (
          <Text style={styles.warning} testID="paypal-email-warning">
            {paypalEmailWarning}
          </Text>
        )}
        <Field
          name="extraDetails"
          label="Extra Details"
          control={control}
          errors={errors}
          maxLength={PAYMENT_METHOD_LIMITS.extraDetails}
          placeholder={typeDef.extraDetailsPlaceholder}
          autoCapitalize="characters"
          autoCorrect={false}
          multiline
          placeholderMatchesText
        />
        <Field
          name="paymentLink"
          label="Payment Link"
          control={control}
          errors={errors}
          maxLength={PAYMENT_METHOD_LIMITS.paymentLink}
          placeholder={typeDef.paymentLinkPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Text style={styles.hint}>A payment link is printed on the invoice with a QR code clients can scan.</Text>
        <Field
          name="instructions"
          label="Instructions"
          control={control}
          errors={errors}
          maxLength={PAYMENT_METHOD_LIMITS.instructions}
          placeholder="e.g. Send a screenshot after paying"
          multiline
          placeholderMatchesText
        />
      </View>

      <View style={styles.card}>
        <Controller
          control={control}
          name="showOnInvoice"
          render={({ field: { value, onChange } }) => (
            <FieldToggleRow
              label="Show on invoices"
              description="Off keeps it saved but never offers it on an invoice."
              wrapDescription
              checked={!!value}
              onToggle={() => {
                onChange(!value);
                // A hidden method is never active.
                if (value) setValue('isDefault', false, { shouldDirty: true });
              }}
              testID="field-showOnInvoice"
            />
          )}
        />
        <Controller
          control={control}
          name="isDefault"
          render={({ field: { value, onChange } }) => (
            <FieldToggleRow
              label="Active"
              description={`Already ticked on every new invoice. Up to ${MAX_ACTIVE_PAYMENT_METHODS} can be active.`}
              wrapDescription
              checked={!!value}
              disabled={!!activeBlockedReason}
              disabledHint={activeBlockedReason ?? undefined}
              onToggle={() => onChange(!value)}
              testID="field-isDefault"
            />
          )}
        />
      </View>

      <Modal visible={deleteModalVisible} transparent animationType="fade" onRequestClose={() => setDeleteModalVisible(false)}>
        <View style={styles.modalBackdrop} testID="confirm-delete-modal">
          <View style={styles.modalCard}>
            <View style={styles.modalIcon}>
              <Feather name="trash-2" size={24} color={colors.danger} />
            </View>
            <Text style={styles.modalTitle}>Delete payment method?</Text>
            <Text style={styles.modalMessage}>
              <Text style={styles.modalMessageBold}>{method?.providerName}</Text> won't be offered on new invoices.
              Invoices that already show it keep it.
            </Text>
            <Pressable
              accessibilityRole="button"
              testID="confirm-delete-btn"
              onPress={handleDelete}
              style={({ pressed }) => [styles.modalDeleteButton, pressed && styles.pressed]}
            >
              <Text style={styles.modalDeleteButtonText}>Yes, Delete</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="cancel-delete-btn"
              onPress={() => setDeleteModalVisible(false)}
              style={({ pressed }) => [styles.modalCancelButton, pressed && styles.pressed]}
            >
              <Text style={styles.modalCancelButtonText}>Keep It</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingScreen>
  );
}

/** Per-field Controller boilerplate, like Edit Business's own `Field`. */
function Field({
  name,
  label,
  control,
  errors,
  ...inputProps
}: {
  name: 'providerName' | 'accountHolder' | 'accountId' | 'extraDetails' | 'paymentLink' | 'instructions';
  label: string;
  control: ReturnType<typeof useForm<PaymentMethodFormValues, unknown, PaymentMethodFormOutput>>['control'];
  errors: Record<string, { message?: string } | undefined>;
} & Omit<React.ComponentProps<typeof FormField>, 'label'>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur } }) => (
        // Single-line fields keep their placeholder on one line: on Android a long hint otherwise wraps to two lines
        // while the field is empty and unfocused, and jumps back to one line on tap.
        <FormField
          {...inputProps}
          numberOfLines={inputProps.multiline ? undefined : 1}
          label={label}
          value={typeof value === 'string' ? value : ''}
          onChangeText={onChange}
          onBlur={onBlur}
          error={errors[name]?.message}
          testID={`field-${name}`}
        />
      )}
    />
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { color: colors.danger, fontWeight: '600' },
  pressed: { opacity: 0.75 },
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
  hint: { fontSize: 12, color: colors.textMuted, marginTop: -8 },
  warning: { fontSize: 12, color: colors.warning, marginTop: -8 },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(11,28,48,0.4)', justifyContent: 'flex-end' },
  modalCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    gap: 12,
    alignItems: 'center',
  },
  modalIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  modalMessage: { fontSize: 13, color: colors.textMuted, textAlign: 'center', lineHeight: 18 },
  modalMessageBold: { fontWeight: '700', color: colors.text },
  modalDeleteButton: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  modalDeleteButtonText: { fontSize: 14, fontWeight: '700', color: colors.primaryText },
  modalCancelButton: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelButtonText: { fontSize: 14, fontWeight: '700', color: colors.text },
}));

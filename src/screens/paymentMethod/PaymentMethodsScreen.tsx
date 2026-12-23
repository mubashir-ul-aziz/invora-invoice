import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { PaymentMethodDetailsSheet } from '@/components/paymentMethod/PaymentMethodDetailsSheet';
import { EmptyStateCard } from '@/components/shared/EmptyStateCard';
import { FAB_LIST_BOTTOM_PADDING, FloatingActionButton } from '@/components/shared/FloatingActionButton';
import { ActivePaymentMethodLimitError } from '@/data/paymentMethod/PaymentMethodRepository';
import { toPaymentMethodDisplay } from '@/domain/paymentMethod/invoiceDisplay';
import {
  activeSwitchBlockedReason,
  MAX_ACTIVE_PAYMENT_METHODS,
  MAX_PAYMENT_METHODS_PER_INVOICE,
  paymentMethodToInput,
  type PaymentMethod,
} from '@/domain/paymentMethod/types';
import type { RootStackParamList } from '@/navigation/types';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { isReadOnlyModeError } from '@/state/businessWriteGuard';
import { usePaymentMethodStore } from '@/state/paymentMethodStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'PaymentMethods'>;

/**
 * Payment Methods: every way a client can pay the business — bank accounts, mobile wallets, PayPal, payment links
 * and anything else — in the order they print on invoices. Each card shows only the provider and account holder
 * (plus an "Active" badge on up to three methods, the ones already ticked on a new
 * invoice); tapping it opens a sheet with every detail, an Active switch (a hidden method can't be turned on) and
 * an Edit button. The arrows change the order. Each invoice picks up to three methods on Invoice Review, and keeps
 * a frozen copy, so changes here never alter an invoice already issued.
 */
export function PaymentMethodsScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { status, methods, error, load, move, update } = usePaymentMethodStore();
  const profileStore = useBusinessProfileStore();
  const [openId, setOpenId] = useState<string | null>(null);
  const [savingActive, setSavingActive] = useState(false);
  // Set when the owner taps an Active switch that can't be turned on: the reason then shows under the provider name.
  const [blockedTap, setBlockedTap] = useState(false);
  // Read from the live list, so the sheet shows the saved state after the Active switch (or a delete elsewhere).
  const openMethod = methods.find((method) => method.id === openId) ?? null;

  const blockedReason = openMethod ? activeSwitchBlockedReason(methods, openMethod.id, openMethod.showOnInvoice) : null;

  const openDetails = (id: string | null) => {
    setBlockedTap(false);
    setOpenId(id);
  };

  const toggleActive = async (method: PaymentMethod, isActive: boolean) => {
    if (blockedReason) {
      setBlockedTap(true);
      return;
    }
    setSavingActive(true);
    try {
      await update(method.id, { ...paymentMethodToInput(method), isDefault: isActive });
    } catch (err) {
      toast.error({
        title: "Couldn't save",
        message:
          isReadOnlyModeError(err) || err instanceof ActivePaymentMethodLimitError
            ? err.message
            : 'The active payment methods could not be changed. Please try again.',
      });
    } finally {
      setSavingActive(false);
    }
  };

  const editOpenMethod = () => {
    if (!openId) return;
    const methodId = openId;
    openDetails(null);
    navigation.navigate('PaymentMethodForm', { methodId });
  };

  useEffect(() => {
    void load();
    if (profileStore.status === 'idle' || profileStore.status === 'error') {
      void profileStore.load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveMethod = async (id: string, direction: -1 | 1) => {
    try {
      await move(id, direction);
    } catch {
      toast.error({ title: "Couldn't reorder", message: 'The new order could not be saved. Please try again.' });
    }
  };

  const noBusiness = profileStore.status === 'ready' && !profileStore.profile;

  if (noBusiness) {
    return (
      <View style={styles.screen} testID="payment-methods-screen">
        <EmptyStateCard
          icon="briefcase"
          title="Add your business first"
          message="Payment methods belong to your business. Save your business details, then add how clients can pay you."
          actionLabel="Add business details"
          onAction={() => navigation.navigate('EditBusiness')}
          testID="payment-methods-no-business"
        />
      </View>
    );
  }

  // No methods yet: one centred card with the create button inside, like the empty Invoices list (no bottom bar).
  if (status === 'ready' && methods.length === 0) {
    return (
      <View style={styles.screen} testID="payment-methods-screen">
        <EmptyStateCard
          icon="credit-card"
          title="No payment methods yet"
          message={`Add a bank account, mobile wallet, PayPal account or payment link. Each invoice can show up to ${MAX_PAYMENT_METHODS_PER_INVOICE} of them.`}
          actionLabel="Add payment method"
          actionIcon="plus"
          onAction={() => navigation.navigate('PaymentMethodForm')}
          testID="payment-methods-empty"
          actionTestID="add-payment-method"
        />
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="payment-methods-screen">
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.intro}>
          Add how clients can pay you. On each invoice you can show up to {MAX_PAYMENT_METHODS_PER_INVOICE} of them in a
          "How to Pay" box beside the totals. Active ones (up to {MAX_ACTIVE_PAYMENT_METHODS}) are already ticked on every new
          invoice.
        </Text>

        {status === 'loading' && methods.length === 0 ? (
          <ActivityIndicator color={colors.primary} testID="payment-methods-loading" />
        ) : status === 'error' && methods.length === 0 ? (
          <View style={styles.errorBox} testID="payment-methods-error">
            <Text style={styles.errorText}>{error ?? "Couldn't load your payment methods."}</Text>
            <ActionButton label="Try again" variant="text" onPress={() => void load()} />
          </View>
        ) : (
          methods.map((method, index) => (
            <PaymentMethodRow
              key={method.id}
              method={method}
              isFirst={index === 0}
              isLast={index === methods.length - 1}
              onPress={() => openDetails(method.id)}
              onMove={(direction) => void moveMethod(method.id, direction)}
            />
          ))
        )}
      </ScrollView>
      <PaymentMethodDetailsSheet
        details={openMethod ? { ...toPaymentMethodDisplay(openMethod), showOnInvoice: openMethod.showOnInvoice } : null}
        onClose={() => openDetails(null)}
        onEdit={editOpenMethod}
        activeSwitch={
          openMethod
            ? {
                checked: openMethod.isDefault,
                onToggle: (isActive) => void toggleActive(openMethod, isActive),
                saving: savingActive,
                blocked: !!blockedReason,
                message: blockedTap ? blockedReason : null,
              }
            : undefined
        }
      />
      {/* Same floating button as "Create invoice" on the Invoices list. */}
      <FloatingActionButton
        label="Add payment method"
        icon="plus"
        accessibilityLabel="Add new payment method"
        onPress={() => navigation.navigate('PaymentMethodForm')}
        testID="add-payment-method"
      />
    </View>
  );
}

function PaymentMethodRow({
  method,
  isFirst,
  isLast,
  onPress,
  onMove,
}: {
  method: PaymentMethod;
  isFirst: boolean;
  isLast: boolean;
  onPress: () => void;
  onMove: (direction: -1 | 1) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.row} testID={`payment-method-row-${method.id}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${method.providerName} details`}
        accessibilityHint="Opens every detail of this payment method"
        onPress={onPress}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
        testID={`payment-method-open-${method.id}`}
      >
        <View style={styles.rowTitleLine}>
          <Text style={styles.rowTitle}>{method.providerName}</Text>
          {method.isDefault && (
            <Text style={styles.activeBadge} testID={`payment-method-active-${method.id}`}>
              Active
            </Text>
          )}
          {!method.showOnInvoice && (
            <Text style={styles.hiddenBadge} testID={`payment-method-hidden-${method.id}`}>
              Hidden
            </Text>
          )}
        </View>
        {!!method.accountHolder && <Text style={styles.rowDetail}>{method.accountHolder}</Text>}
      </Pressable>
      <View style={styles.moveColumn}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Move ${method.providerName} up`}
          accessibilityState={{ disabled: isFirst }}
          disabled={isFirst}
          onPress={() => onMove(-1)}
          hitSlop={8}
          testID={`payment-method-up-${method.id}`}
        >
          <Feather name="chevron-up" size={20} color={isFirst ? colors.border : colors.textMuted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Move ${method.providerName} down`}
          accessibilityState={{ disabled: isLast }}
          disabled={isLast}
          onPress={() => onMove(1)}
          hitSlop={8}
          testID={`payment-method-down-${method.id}`}
        >
          <Feather name="chevron-down" size={20} color={isLast ? colors.border : colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  // Room for the last card to scroll clear of the floating Add button.
  content: { padding: 16, gap: 12, paddingBottom: FAB_LIST_BOTTOM_PADDING },
  intro: { fontSize: 13, color: colors.textMuted },
  errorBox: { alignItems: 'center', gap: 8, padding: 16 },
  errorText: { fontSize: 13, color: colors.text, textAlign: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 16,
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 12,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.7 },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1 },
  rowDetail: { fontSize: 12, color: colors.textMuted },
  activeBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.success,
    backgroundColor: colors.successBg,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  // Same pill as "Active", in muted grey: the method is saved but not offered on new invoices.
  hiddenBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    backgroundColor: colors.background,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  moveColumn: { alignItems: 'center', gap: 6 },
}));

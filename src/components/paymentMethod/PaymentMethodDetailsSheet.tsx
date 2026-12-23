import React from 'react';
import { View } from 'react-native';

import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { BottomSheet } from '@/components/shared/BottomSheet';
import { Text } from '@/components/shared/ScaledText';
import { ToggleSwitch } from '@/components/shared/ToggleSwitch';
import type { InvoicePaymentMethodDisplay } from '@/domain/paymentMethod/invoiceDisplay';
import { getPaymentMethodType } from '@/domain/paymentMethod/types';
import { spacing } from '@/theme/colors';
import { makeStyles } from '@/theme/theme';

/** What the sheet shows: one method's details, plus whether it is offered on invoices (saved methods only). */
export type PaymentMethodSheetDetails = InvoicePaymentMethodDisplay & { showOnInvoice?: boolean };

interface Props {
  /** The method to show; null keeps the sheet closed. */
  details: PaymentMethodSheetDetails | null;
  onClose: () => void;
  /** Adds a full-width Edit button, sticky at the bottom. Leave out for a read-only sheet. */
  onEdit?: () => void;
  /**
   * Adds an Active switch beside the provider name. When it can't be turned on (`blocked`) it looks
   * disabled but still reports taps, so the caller can answer with a full-width `message` under the name and switch. Leave out for a
   * read-only sheet.
   */
  activeSwitch?: { checked: boolean; onToggle: (isActive: boolean) => void; saving?: boolean; blocked?: boolean; message?: string | null };
  testID?: string;
}

/**
 * Every detail of one payment method in a bottom sheet. The provider name stays at the top, the details scroll
 * inside the sheet when they are long. Payment Methods passes `activeSwitch` and `onEdit`; Invoice Detail passes
 * neither, for a read-only view of a method frozen on the invoice.
 */
export function PaymentMethodDetailsSheet({ details, onClose, onEdit, activeSwitch, testID = 'payment-method-sheet' }: Props) {
  const styles = useStyles();

  const rows: { label: string; value: string | null; testID: string }[] = details
    ? [
        { label: 'Type', value: getPaymentMethodType(details.type).label, testID: 'type' },
        { label: 'Account Holder', value: details.accountHolder, testID: 'account-holder' },
        { label: details.accountIdLabel, value: details.accountId, testID: 'account-id' },
        { label: 'Extra Details', value: details.extraDetails, testID: 'extra-details' },
        { label: 'Payment Link', value: details.paymentLink, testID: 'payment-link' },
        { label: 'Instructions', value: details.instructions, testID: 'instructions' },
        {
          label: 'Show on Invoices',
          value: details.showOnInvoice === undefined ? null : details.showOnInvoice ? 'Yes' : 'No',
          testID: 'show-on-invoice',
        },
      ]
    : [];

  return (
    <BottomSheet
      visible={!!details}
      onClose={onClose}
      accessibilityLabel={details ? `${details.providerName} details` : undefined}
      testID={testID}
      header={
        details ? (
          <View style={styles.header}>
            <View style={styles.headerRow}>
              <Text style={styles.title} testID={`${testID}-title`}>
                {details.providerName}
              </Text>
              {activeSwitch && (
                <View style={[styles.activeToggle, activeSwitch.blocked && styles.activeToggleBlocked]}>
                  <Text style={styles.activeLabel}>Active</Text>
                  <ToggleSwitch
                    checked={activeSwitch.checked}
                    disabled={activeSwitch.saving}
                    onToggle={activeSwitch.onToggle}
                    accessibilityLabel="Active payment method"
                    testID={`${testID}-active`}
                  />
                </View>
              )}
            </View>
            {/* Its own full-width line, so showing it never moves the switch. */}
            {!!activeSwitch?.message && (
              <Text style={styles.activeMessage} accessibilityLiveRegion="polite" testID={`${testID}-active-message`}>
                {activeSwitch.message}
              </Text>
            )}
          </View>
        ) : null
      }
      footer={
        onEdit ? <BottomActionBar primary={{ label: 'Edit', icon: 'edit-2', onPress: onEdit, testID: `${testID}-edit` }} /> : undefined
      }
    >
      <View style={styles.rows}>
        {rows
          .filter((row) => !!row.value)
          .map((row) => (
            <View key={row.testID} style={styles.row} testID={`${testID}-${row.testID}`}>
              <Text style={styles.rowLabel}>{row.label}</Text>
              <Text style={styles.rowValue} selectable>
                {row.value}
              </Text>
            </View>
          ))}
      </View>
    </BottomSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  header: { gap: spacing.sm },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, minWidth: 0, fontSize: 18, fontWeight: '700', color: colors.text },
  activeMessage: { fontSize: 13, color: colors.danger },
  activeToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0 },
  activeToggleBlocked: { opacity: 0.5 },
  activeLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  rows: { gap: spacing.sm },
  row: {
    gap: 2,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  rowValue: { fontSize: 14, color: colors.text },
}));

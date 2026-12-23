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
  /** Adds a Default switch beside the provider name. Leave out for a read-only sheet. */
  defaultSwitch?: { checked: boolean; onToggle: (isDefault: boolean) => void; saving?: boolean };
  testID?: string;
}

/**
 * Every detail of one payment method in a bottom sheet. The provider name stays at the top, the details scroll
 * inside the sheet when they are long. Payment Methods passes `defaultSwitch` and `onEdit`; Invoice Detail passes
 * neither, for a read-only view of a method frozen on the invoice.
 */
export function PaymentMethodDetailsSheet({ details, onClose, onEdit, defaultSwitch, testID = 'payment-method-sheet' }: Props) {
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
          <View style={styles.headerRow}>
            <Text style={styles.title} testID={`${testID}-title`}>
              {details.providerName}
            </Text>
            {defaultSwitch && (
              <View style={styles.defaultToggle}>
                <Text style={styles.defaultLabel}>Default</Text>
                <ToggleSwitch
                  checked={defaultSwitch.checked}
                  disabled={defaultSwitch.saving}
                  onToggle={defaultSwitch.onToggle}
                  accessibilityLabel="Default payment method"
                  testID={`${testID}-default`}
                />
              </View>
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, minWidth: 0, fontSize: 18, fontWeight: '700', color: colors.text },
  defaultToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0 },
  defaultLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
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

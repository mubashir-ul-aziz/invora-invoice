import { Feather } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { FieldToggleRow } from '@/components/invoiceType/FieldToggleRow';
import {
  describePaymentMethod,
  MAX_PAYMENT_METHODS_PER_INVOICE,
  selectableMethods,
  type PaymentMethod,
} from '@/domain/paymentMethod/types';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  methods: PaymentMethod[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onManage: () => void;
  /**
   * Shown under the title on Edit Invoice, explaining that untouched ticks keep the details the invoice was issued
   * with. Null on a new invoice.
   */
  note?: string | null;
  testID?: string;
}

/**
 * Invoice Review's "Payment Methods" card: tick up to three saved methods to print in the PDF's "How to Pay" box,
 * beside the totals. Methods hidden from invoices aren't offered. With none saved yet, it explains what they are
 * and links to the Payment Methods screen.
 */
export function InvoicePaymentMethodsCard({ methods, selectedIds, onToggle, onManage, note, testID = 'invoice-payment-methods' }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const offered = selectableMethods(methods);

  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.headerRow}>
        <View style={styles.titleRow}>
          <Feather name="credit-card" size={16} color={colors.primary} />
          <Text style={styles.title}>Payment Methods</Text>
        </View>
        <ActionButton label="Manage" onPress={onManage} testID={`${testID}-manage`} />
      </View>
      {offered.length === 0 ? (
        <Text style={styles.hint} testID={`${testID}-empty`}>
          Add your bank, wallet, PayPal or payment link details to show clients how to pay you.
        </Text>
      ) : (
        <>
          <Text style={styles.hint} testID={`${testID}-count`}>
            Shown in the "How to Pay" box on the invoice · {selectedIds.length} of {MAX_PAYMENT_METHODS_PER_INVOICE} selected
          </Text>
          {!!note && <Text style={styles.note}>{note}</Text>}
          <View style={styles.list}>
            {offered.map((method) => (
              <FieldToggleRow
                key={method.id}
                label={method.providerName}
                description={describePaymentMethod(method)}
                checked={selectedIds.includes(method.id)}
                onToggle={() => onToggle(method.id)}
                testID={`${testID}-toggle-${method.id}`}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted },
  note: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic' },
  list: { gap: 4 },
}));

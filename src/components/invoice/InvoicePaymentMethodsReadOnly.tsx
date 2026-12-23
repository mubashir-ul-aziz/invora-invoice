import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { PaymentMethodDetailsSheet } from '@/components/paymentMethod/PaymentMethodDetailsSheet';
import { Text } from '@/components/shared/ScaledText';
import type { InvoicePaymentMethodDisplay } from '@/domain/paymentMethod/invoiceDisplay';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  methods: InvoicePaymentMethodDisplay[];
  testID?: string;
}

/**
 * Invoice Detail's read-only "Payment Methods" card: the methods this invoice shows clients in its "How to Pay"
 * box (frozen when the invoice was saved). Each row shows the provider and account holder; tapping it opens every
 * detail in a read-only bottom sheet, the same one Payment Methods uses, without its Default switch or Edit
 * button. Renders nothing when the invoice shows no payment methods.
 */
export function InvoicePaymentMethodsReadOnly({ methods, testID = 'invoice-detail-payment-methods' }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  if (methods.length === 0) {
    return null;
  }
  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Payment Methods</Text>
        <Text style={styles.caption}>Read-only view</Text>
      </View>
      {methods.map((method, index) => (
        <Pressable
          key={`${method.providerName}-${index}`}
          accessibilityRole="button"
          accessibilityLabel={`${method.providerName} details`}
          accessibilityHint="Opens every detail of this payment method"
          onPress={() => setOpenIndex(index)}
          style={({ pressed }) => [styles.row, index > 0 && styles.rowDivider, pressed && styles.pressed]}
          testID={`${testID}-${index}`}
        >
          <View style={styles.rowText}>
            <Text style={styles.provider}>{method.providerName}</Text>
            {!!method.accountHolder && (
              // One line; a longer name ends in "…" (the full name is in the details sheet).
              <Text style={styles.holder} numberOfLines={1} ellipsizeMode="tail">
                {method.accountHolder}
              </Text>
            )}
          </View>
          <Feather name="chevron-right" size={18} color={colors.textMuted} />
        </Pressable>
      ))}
      {openIndex !== null && (
        <PaymentMethodDetailsSheet
          details={methods[openIndex] ?? null}
          onClose={() => setOpenIndex(null)}
          testID={`${testID}-sheet`}
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 4,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 15, fontWeight: '700', color: colors.text },
  caption: { fontSize: 11, color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, minHeight: 44 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  provider: { fontSize: 14, fontWeight: '700', color: colors.text },
  holder: { fontSize: 12, color: colors.textMuted },
}));

import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';

import type { Payment, PaymentMethod } from '@/domain/payment/types';
import { PAYMENT_METHOD_LABELS } from '@/domain/payment/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { Glyph, type GlyphName } from '@/components/shared/CurrencyIcon';
import { useInvoiceFormatMoney } from '@/state/currencyContext';
import { makeStyles, makeThemed, useTheme } from '@/theme/theme';

interface Props {
  payment: Payment;
  onPress?: () => void;
  /** Hidden on Invoice Detail's payment summary, where every row already belongs to the same invoice/customer. */
  showInvoiceAndCustomer?: boolean;
  testID?: string;
}

/** Per-method icon + tint — same "one deterministic mapping per enum value" convention as `ItemListRow`'s `METHOD_STYLE`. Exported so other payment-method displays (e.g. `PaymentFormFields`'s method picker) reuse the same mapping. */
export const usePaymentMethodStyles = makeThemed(
  (colors): Record<PaymentMethod, { icon: GlyphName; bg: string; fg: string }> => ({
    cash: { icon: 'currency', bg: colors.tintGreen, fg: colors.onTintGreen },
    bank_transfer: { icon: 'repeat', bg: colors.tintSlate, fg: colors.onTintSlate },
    card: { icon: 'credit-card', bg: colors.tintBlue, fg: colors.primary },
    paypal: { icon: 'globe', bg: colors.tintNavy, fg: colors.onTintNavy },
    other: { icon: 'more-horizontal', bg: colors.lockedBg, fg: colors.textMuted },
  }),
);

/**
 * One payment row — used on Payment History, Customer History, and Invoice
 * Detail's payment summary. Restyled to match the Stitch "Payment History"
 * ledger card: a per-method icon, invoice/customer title (unchanged text —
 * `"{invoiceNumber} · {customerName}"`, asserted directly by
 * `PaymentHistoryScreen.test.tsx`), a method + date subtitle, and the amount
 * (unchanged plain `.toFixed(2)` text, same test) with a separate "+" sibling
 * rather than concatenating it into the amount string.
 *
 * The Stitch mock's per-row "Settled / Partial / Paid in Full" status badge
 * describes the *invoice's* status at view time, not the payment itself —
 * computing that per row would mean an extra invoice lookup per payment
 * (Payment History can list every payment across every invoice), so it
 * isn't reproduced here; the method badge below already gives each row a
 * real, payment-level category.
 */
export function PaymentListRow({ payment, onPress, showInvoiceAndCustomer = true, testID }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const methodStyle = usePaymentMethodStyles()[payment.method];
  // In the payment's own invoice currency (C-01), not the business currency.
  const formatMoney = useInvoiceFormatMoney(payment.currency);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Payment of ${formatMoney(payment.amount)}`}
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && !!onPress && styles.pressed]}
    >
      <View style={[styles.icon, { backgroundColor: methodStyle.bg }]}>
        <Glyph name={methodStyle.icon} size={18} color={methodStyle.fg} />
      </View>
      <View style={styles.info}>
        {showInvoiceAndCustomer && (
          <Text style={styles.title} numberOfLines={2}>
            {payment.invoiceNumber} · {payment.customerName}
          </Text>
        )}
        <View style={styles.subtitleRow}>
          <Text style={styles.subtitle} numberOfLines={1}>
            {PAYMENT_METHOD_LABELS[payment.method]}
          </Text>
          <Text style={styles.dot}>•</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {formatDate(payment.paymentDate)}
          </Text>
        </View>
        {!!payment.reference && (
          <Text style={styles.reference} numberOfLines={1}>
            Ref: {payment.reference}
          </Text>
        )}
      </View>
      <View style={styles.trailing}>
        <View style={styles.amountRow}>
          <Text style={styles.amountSign}>+</Text>
          <Text style={styles.amount}>{formatMoney(payment.amount)}</Text>
        </View>
        {!!onPress && (
          <View style={styles.editRow}>
            <Text style={styles.editLabel}>Edit</Text>
            <Feather name="chevron-right" size={12} color={colors.primary} />
          </View>
        )}
      </View>
    </Pressable>
  );
}

/** Unambiguous day-month-year display (BUG-19) — see `formatDisplayDate`. */
function formatDate(isoDate: string): string {
  return formatDisplayDate(isoDate);
}

const useStyles = makeStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  pressed: { opacity: 0.7 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 },
  info: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 14, fontWeight: '600', color: colors.text },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  subtitle: { fontSize: 12, color: colors.textMuted },
  dot: { fontSize: 12, color: colors.textMuted },
  reference: { fontSize: 11, color: colors.textMuted },
  trailing: { alignItems: 'flex-end', gap: 4, flexShrink: 0 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 1 },
  amountSign: { fontSize: 14, fontWeight: '700', color: colors.text },
  amount: { fontSize: 15, fontWeight: '700', color: colors.text },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  editLabel: { fontSize: 11, fontWeight: '600', color: colors.primary },
}));

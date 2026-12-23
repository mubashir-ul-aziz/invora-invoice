import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import type { Payment, PaymentMethod } from '@/domain/payment/types';
import { PAYMENT_METHOD_LABELS } from '@/domain/payment/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { Glyph, type GlyphName } from '@/components/shared/CurrencyIcon';
import { useInvoiceFormatMoney } from '@/state/currencyContext';
import { makeStyles, makeThemed, useTheme } from '@/theme/theme';

interface Props {
  payment: Payment;
  /** Makes the whole row tappable (Payment History). */
  onPress?: () => void;
  /** Invoice Detail only: makes just the "Edit" label a button, leaving the row itself not tappable. */
  onEditPress?: () => void;
  /** Hidden on Invoice Detail's payment summary, where every row already belongs to the same invoice/customer. */
  showInvoiceAndCustomer?: boolean;
  /**
   * Invoice Detail only: hides the plain "Ref:" line and shows a "Det:"
   * button above "Edit" that calls this when pressed. Payment History leaves
   * it unset and keeps the plain "Ref:" line.
   */
  onReferencePress?: () => void;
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
export function PaymentListRow({ payment, onPress, onEditPress, showInvoiceAndCustomer = true, onReferencePress, testID }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const methodStyle = usePaymentMethodStyles()[payment.method];
  // In the payment's own invoice currency (C-01), not the business currency.
  const formatMoney = useInvoiceFormatMoney(payment.currency);
  return (
    <Pressable
      // A non-tappable row must not group its children, or screen readers can't reach the Det/Edit buttons.
      accessible={!!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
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
        {/* Method • date on the left, "Det:" (Invoice Detail only) on the same line at the right edge. */}
        <View style={styles.subtitleLine}>
          <View style={styles.subtitleRow}>
            <Text style={styles.subtitle} numberOfLines={1}>
              {PAYMENT_METHOD_LABELS[payment.method]}
            </Text>
            <Text style={styles.dot}>•</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {formatDate(payment.paymentDate)}
            </Text>
          </View>
          {!!onReferencePress && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Payment details, open payment history"
              testID={testID ? `${testID}-reference` : undefined}
              onPress={onReferencePress}
              hitSlop={6}
              style={({ pressed }) => [styles.editRow, pressed && styles.pressed]}
            >
              <Text style={styles.referenceLink} numberOfLines={1}>
                Det:
              </Text>
              <Feather name="chevron-right" size={12} color={colors.primary} />
            </Pressable>
          )}
        </View>
        {!!payment.reference && !onReferencePress && (
          <Text style={styles.reference} numberOfLines={1}>
            Ref: {payment.reference}
          </Text>
        )}
        {/* Amount gets its own line so a large amount never overlaps the method/date text. */}
        <View style={styles.footer}>
          <View style={styles.amountRow}>
            <Text style={styles.amountSign}>+</Text>
            <Text style={styles.amount}>{formatMoney(payment.amount)}</Text>
          </View>
          {onEditPress ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit payment of ${formatMoney(payment.amount)}`}
              testID={testID ? `${testID}-edit` : undefined}
              onPress={onEditPress}
              hitSlop={6}
              style={({ pressed }) => [styles.editRow, pressed && styles.pressed]}
            >
              <Text style={styles.editLabel}>Edit</Text>
              <Feather name="chevron-right" size={12} color={colors.primary} />
            </Pressable>
          ) : (
            !!onPress && (
              <View style={styles.editRow}>
                <Text style={styles.editLabel}>Edit</Text>
                <Feather name="chevron-right" size={12} color={colors.primary} />
              </View>
            )
          )}
        </View>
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
  subtitleLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  subtitleRow: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 5 },
  subtitle: { fontSize: 12, color: colors.textMuted },
  dot: { fontSize: 12, color: colors.textMuted },
  reference: { fontSize: 11, color: colors.textMuted },
  footer: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', gap: 1, flexShrink: 0 },
  amountSign: { fontSize: 14, fontWeight: '700', color: colors.text },
  amount: { fontSize: 15, fontWeight: '700', color: colors.text },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 1, flexShrink: 0 },
  referenceLink: { fontSize: 11, fontWeight: '600', color: colors.primary },
  editLabel: { fontSize: 11, fontWeight: '600', color: colors.primary },
}));

import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import type { CustomerActivityEntry } from '@/domain/customer/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { useInvoiceFormatMoney } from '@/state/currencyContext';
import { makeStyles } from '@/theme/theme';

interface Props {
  entry: CustomerActivityEntry;
  testID?: string;
}

/** One row on the Customer History screen — an invoice or a payment, newest-first. */
export function CustomerActivityRow({ entry, testID }: Props) {
  const styles = useStyles();
  const isInvoice = entry.type === 'invoice';
  // Each row in its own invoice's currency (C-01).
  const formatMoney = useInvoiceFormatMoney(entry.currency);
  return (
    <View style={styles.row} testID={testID}>
      <View
        style={[styles.badge, isInvoice ? styles.badgeInvoice : styles.badgePayment]}
        testID={testID ? `${testID}-badge` : undefined}
      >
        <Text style={styles.badgeLabel}>{isInvoice ? 'Invoice' : 'Payment'}</Text>
      </View>
      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={2}>
          {entry.title}
        </Text>
        <Text style={styles.date}>{formatDate(entry.date)}</Text>
      </View>
      <View style={styles.amountColumn}>
        <Text style={styles.amount}>{formatMoney(entry.amount)}</Text>
        {!!entry.status && <Text style={styles.status}>{entry.status}</Text>}
      </View>
    </View>
  );
}

/** Unambiguous day-month-year display (BUG-19) — see `formatDisplayDate`. */
function formatDate(iso: string): string {
  return formatDisplayDate(iso);
}

const useStyles = makeStyles((colors) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  badge: { borderRadius: 8, paddingVertical: 4, paddingHorizontal: 8 },
  badgeInvoice: { backgroundColor: colors.tintBlue },
  badgePayment: { backgroundColor: colors.successBg },
  badgeLabel: { fontSize: 11, fontWeight: '700', color: colors.text },
  info: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '600', color: colors.text },
  date: { fontSize: 12, color: colors.textMuted },
  amountColumn: { alignItems: 'flex-end', gap: 2 },
  amount: { fontSize: 14, fontWeight: '700', color: colors.text },
  status: { fontSize: 11, color: colors.textMuted },
}));

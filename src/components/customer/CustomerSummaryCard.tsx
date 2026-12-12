import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import type { CustomerBalanceSummary } from '@/domain/customer/types';
import { useFormatMoney } from '@/state/currencyContext';
import { makeStyles } from '@/theme/theme';

interface Props {
  summary: CustomerBalanceSummary;
  testID?: string;
}

/**
 * The five numbers Customer Detail shows — always rendered from a
 * `CustomerBalanceSummary` that was *calculated* by a `CustomerActivityRepository`
 * (see `data/customerActivity/`), never from a stored field on `Customer`.
 */
export function CustomerSummaryCard({ summary, testID }: Props) {
  const styles = useStyles();
  const formatMoney = useFormatMoney();
  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.row}>
        <SummaryTile label="Total billed" value={formatMoney(summary.totalBilled)} testID="summary-billed" />
        <SummaryTile label="Total paid" value={formatMoney(summary.totalPaid)} testID="summary-paid" />
      </View>
      <View style={styles.row}>
        <SummaryTile
          label="Outstanding"
          value={formatMoney(summary.outstanding)}
          emphasis={summary.outstanding > 0}
          testID="summary-outstanding"
        />
        <SummaryTile
          label="Overdue"
          value={formatMoney(summary.overdueAmount)}
          danger={summary.overdueAmount > 0}
          testID="summary-overdue"
        />
      </View>
      <SummaryTile label="Invoices" value={String(summary.invoiceCount)} testID="summary-invoice-count" />
    </View>
  );
}

function SummaryTile({
  label,
  value,
  emphasis,
  danger,
  testID,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
  danger?: boolean;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.tile} testID={testID}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={[styles.tileValue, emphasis && styles.tileValueEmphasis, danger && styles.tileValueDanger]}>
        {value}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  row: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, gap: 4 },
  tileLabel: { fontSize: 12, color: colors.textMuted },
  tileValue: { fontSize: 18, fontWeight: '700', color: colors.text },
  tileValueEmphasis: { color: colors.primary },
  tileValueDanger: { color: colors.danger },
}));

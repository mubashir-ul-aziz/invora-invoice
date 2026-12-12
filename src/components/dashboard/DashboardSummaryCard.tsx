import { Feather } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { formatAmount } from '@/domain/business/currency';
import type { DashboardSummary } from '@/domain/dashboard/types';
import { useCurrencySymbol } from '@/state/currencyContext';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  summary: DashboardSummary;
  testID?: string;
}

/**
 * The Dashboard's 2x2 key-metrics grid (Total Sales / Collected / Outstanding
 * / Overdue) — always rendered from a `DashboardSummary` that was
 * *calculated* by `domain/dashboard/calculations.ts`, never a hard-coded or
 * stored figure. Matches the Stitch "Key Metrics" cards: a label + icon
 * chip, a large value, and a real, derived secondary line where one exists.
 */
export function DashboardSummaryCard({ summary, testID }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const collectedPercent = summary.totalSales > 0 ? (summary.totalPaid / summary.totalSales) * 100 : 0;
  const currencySymbol = useCurrencySymbol();

  return (
    <View style={styles.grid} testID={testID}>
      <View style={styles.row}>
        <MetricTile
          label="Total sales"
          value={formatAmount(summary.totalSales)}
          currencySymbol={currencySymbol}
          icon="trending-up"
          iconBg={colors.tintBlue}
          iconColor={colors.primary}
          testID="summary-total-sales"
        />
        <MetricTile
          label="Collected"
          value={formatAmount(summary.totalPaid)}
          currencySymbol={currencySymbol}
          icon="check-circle"
          iconBg={colors.successBg}
          iconColor={colors.success}
          testID="summary-total-paid"
        >
          <Text style={styles.secondaryText}>{collectedPercent.toFixed(1)}% collected</Text>
        </MetricTile>
      </View>
      <View style={styles.row}>
        <MetricTile
          label="Outstanding"
          value={formatAmount(summary.totalOutstanding)}
          currencySymbol={currencySymbol}
          icon="clock"
          iconBg={colors.lockedBg}
          iconColor={colors.textMuted}
          emphasis={summary.totalOutstanding > 0}
          testID="summary-total-outstanding"
        >
          <Text style={styles.secondaryText}>{summary.pendingCount} pending</Text>
        </MetricTile>
        <MetricTile
          label="Overdue"
          value={formatAmount(summary.totalOverdue)}
          currencySymbol={currencySymbol}
          icon="alert-circle"
          iconBg={colors.dangerBg}
          iconColor={colors.danger}
          danger={summary.totalOverdue > 0}
          testID="summary-total-overdue"
        >
          <Text style={[styles.secondaryText, summary.overdueCount > 0 && styles.dangerText]}>
            {summary.overdueCount} overdue
          </Text>
        </MetricTile>
      </View>
    </View>
  );
}

function MetricTile({
  label,
  value,
  currencySymbol,
  icon,
  iconBg,
  iconColor,
  emphasis,
  danger,
  testID,
  children,
}: {
  label: string;
  value: string;
  currencySymbol: string;
  icon: keyof typeof Feather.glyphMap;
  iconBg: string;
  iconColor: string;
  emphasis?: boolean;
  danger?: boolean;
  testID?: string;
  children?: React.ReactNode;
}) {
  const styles = useStyles();
  return (
    <View style={styles.tile} testID={testID}>
      <View style={styles.tileHeader}>
        <Text style={styles.tileLabel} numberOfLines={1}>
          {label}
        </Text>
        <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
          <Feather name={icon} size={14} color={iconColor} />
        </View>
      </View>
      <View style={styles.tileValueRow}>
        <Text style={[styles.tileValue, emphasis && styles.tileValueEmphasis, danger && styles.tileValueDanger]}>
          {currencySymbol}
        </Text>
        <Text style={[styles.tileValue, emphasis && styles.tileValueEmphasis, danger && styles.tileValueDanger]}>
          {value}
        </Text>
      </View>
      {children}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  grid: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  tileHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tileLabel: { fontSize: 11, color: colors.textMuted, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.3 },
  iconBox: { width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  tileValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 1 },
  tileValue: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 4 },
  tileValueEmphasis: { color: colors.primary },
  tileValueDanger: { color: colors.danger },
  secondaryText: { fontSize: 11, color: colors.textMuted, fontWeight: '500' },
  dangerText: { color: colors.danger },
}));

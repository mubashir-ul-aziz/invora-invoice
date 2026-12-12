import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import type { InvoiceTotals } from '@/domain/invoice/calculations';
import { useFormatMoney } from '@/state/currencyContext';
import { makeStyles } from '@/theme/theme';

interface Props {
  totals: InvoiceTotals;
  testID?: string;
}

/**
 * Renders whatever `InvoiceTotals` it's handed — it never sums lines or
 * applies a discount/tax rate itself. Per `MVP_BUILD_PLAN.md` §3, all of that
 * math lives in `domain/invoice/calculations.ts`; this component is display
 * only, used on both the not-yet-saved Review screen (fed a live preview)
 * and Invoice Detail (fed the frozen historical totals).
 */
export function InvoiceTotalsSummary({ totals, testID }: Props) {
  const styles = useStyles();
  const formatMoney = useFormatMoney();
  return (
    <View style={styles.card} testID={testID}>
      <Row label="Subtotal" value={totals.subtotal} formatMoney={formatMoney} testID="totals-subtotal" />
      {totals.discountTotal > 0 && (
        <Row label="Discount" value={-totals.discountTotal} formatMoney={formatMoney} testID="totals-discount" />
      )}
      {totals.taxTotal > 0 && (
        <Row label="Tax" value={totals.taxTotal} formatMoney={formatMoney} testID="totals-tax" />
      )}
      <View style={styles.divider} />
      <Row
        label="Grand total"
        value={totals.grandTotal}
        formatMoney={formatMoney}
        emphasis
        testID="totals-grand-total"
      />
    </View>
  );
}

function Row({
  label,
  value,
  formatMoney,
  emphasis,
  testID,
}: {
  label: string;
  value: number;
  formatMoney: (amount: number) => string;
  emphasis?: boolean;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.row} testID={testID}>
      <Text style={[styles.label, emphasis && styles.emphasisLabel]}>{label}</Text>
      <Text style={[styles.value, emphasis && styles.emphasisValue]}>{formatMoney(value)}</Text>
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
    gap: 8,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 13, color: colors.textMuted },
  value: { fontSize: 13, color: colors.text },
  emphasisLabel: { fontSize: 16, fontWeight: '700', color: colors.text },
  emphasisValue: { fontSize: 16, fontWeight: '700', color: colors.primary },
  divider: { height: 1, backgroundColor: colors.border },
}));

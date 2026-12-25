import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo } from 'react';
import { ScrollView, View } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { ExampleInvoiceFlag } from '@/components/invoice/ExampleInvoiceFlag';
import { InvoiceStatusBadge } from '@/components/invoice/InvoiceStatusBadge';
import { getExampleInvoices } from '@/domain/exampleInvoice/exampleInvoices';
import { todayLocalIso } from '@/domain/shared/localDate';
import type { RootStackParamList } from '@/navigation/types';
import { useCurrencyCode, useFormatMoney } from '@/state/currencyContext';
import { surfaces } from '@/theme/surfaces';
import { makeStyles } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ExampleInvoices'>;

/**
 * "Example Invoices": one ready-made invoice per invoice type, always available from Settings. They are built in
 * code (`domain/exampleInvoice`), so there is nothing here to edit or delete.
 */
export function ExampleInvoicesScreen({ navigation }: Props) {
  const styles = useStyles();
  const currency = useCurrencyCode();
  const formatMoney = useFormatMoney();
  const today = todayLocalIso();
  const examples = useMemo(() => getExampleInvoices({ today, currency }), [today, currency]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="example-invoices-screen">
      <Text style={styles.intro}>
        See what each invoice type looks like. These are not real invoices and are never added to your totals.
      </Text>
      {examples.map(({ typeId, typeLabel, status, data }) => (
        <PressableScale
          key={typeId}
          accessibilityRole="button"
          accessibilityLabel={`Open the ${typeLabel} example invoice`}
          testID={`example-invoice-row-${typeId}`}
          onPress={() => navigation.navigate('ExampleInvoice', { typeId })}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        >
          <View style={styles.info}>
            <Text style={styles.type}>{typeLabel}</Text>
            <Text style={styles.customer}>{data.customer.name}</Text>
            <View style={styles.numberRow}>
              <Text style={styles.number}>{data.invoiceNumber}</Text>
              <ExampleInvoiceFlag />
            </View>
          </View>
          <View style={styles.trailing}>
            <Text style={styles.total}>{formatMoney(data.totals.grandTotal)}</Text>
            <InvoiceStatusBadge status={status} style={styles.badge} />
          </View>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  intro: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  row: { ...surfaces.row(colors), flexDirection: 'row', justifyContent: 'space-between', gap: 10, padding: 14 },
  pressed: { opacity: 0.7 },
  info: { flex: 1, minWidth: 0, gap: 3 },
  type: { fontSize: 15, fontWeight: '700', color: colors.text },
  customer: { fontSize: 13, color: colors.textMuted },
  numberRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 },
  number: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  trailing: { alignItems: 'flex-end', gap: 6, flexShrink: 0 },
  total: { fontSize: 16, fontWeight: '700', color: colors.text },
  badge: { alignSelf: 'flex-end' },
}));

import React from 'react';
import { View } from 'react-native';
import { MAX_FONT_SCALE_TIGHT, Text } from '@/components/shared/ScaledText';

import { EXAMPLE_INVOICE_FLAG } from '@/domain/exampleInvoice/exampleInvoices';
import { makeStyles } from '@/theme/theme';

/** The "Example Invoice" pill shown beside an example's invoice number. */
export function ExampleInvoiceFlag() {
  const styles = useStyles();
  return (
    <View style={styles.flag}>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE_TIGHT} style={styles.text}>
        {EXAMPLE_INVOICE_FLAG}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  flag: { borderWidth: 1, borderColor: colors.primary, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  text: { fontSize: 11, fontWeight: '700', color: colors.primary },
}));

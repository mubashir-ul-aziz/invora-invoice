import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { PdfPaperPreview } from '@/components/pdf/PdfPaperPreview';
import { getPdfService } from '@/data/container';
import { shareExampleInvoice } from '@/data/pdf/shareExampleInvoice';
import { getExampleInvoice } from '@/domain/exampleInvoice/exampleInvoices';
import { logPdfDiagnostic } from '@/domain/pdf/pdfErrors';
import { todayLocalIso } from '@/domain/shared/localDate';
import type { RootStackParamList } from '@/navigation/types';
import { useCurrencyCode } from '@/state/currencyContext';
import { toast } from '@/state/toastStore';
import { makeStyles } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ExampleInvoice'>;

/** One example invoice, view-only. Sharing its PDF is the only thing that can be done with it. */
export function ExampleInvoiceScreen({ route }: Props) {
  const styles = useStyles();
  const currency = useCurrencyCode();
  const { typeId } = route.params;
  const today = todayLocalIso();
  const example = useMemo(() => getExampleInvoice(typeId, { today, currency }), [typeId, today, currency]);
  const [sharing, setSharing] = useState(false);
  // Web can't make PDF files (H-03): the example is still shown, with the reason in place of the button.
  const unavailableReason = getPdfService().unavailableReason;

  if (!example) {
    return (
      <View style={styles.centered}>
        <Text style={styles.message}>This example is not available.</Text>
      </View>
    );
  }

  const share = async () => {
    setSharing(true);
    try {
      await shareExampleInvoice(example);
    } catch (err) {
      logPdfDiagnostic('sharing an example invoice failed', err);
      toast.error({ title: "Couldn't complete this action", message: 'The PDF could not be shared.' });
    } finally {
      setSharing(false);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} testID="example-invoice-screen">
        <PdfPaperPreview data={example.data} />
      </ScrollView>
      <View style={styles.footer}>
        {unavailableReason ? (
          <Text style={styles.message} testID="example-invoice-unavailable">
            {unavailableReason}
          </Text>
        ) : (
          <ActionButton
            label={sharing ? 'Preparing PDF…' : 'Share PDF'}
            icon="share"
            variant="primary"
            size="large"
            disabled={sharing}
            onPress={share}
            testID="example-invoice-share"
          />
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 24 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.background },
  message: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  footer: { padding: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
}));

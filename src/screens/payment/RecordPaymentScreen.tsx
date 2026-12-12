import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { InvoiceStatusBadge } from '@/components/invoice/InvoiceStatusBadge';
import { PaymentFormFields } from '@/components/payment/PaymentFormFields';
import { PaymentSummaryCard } from '@/components/payment/PaymentSummaryCard';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { InvoiceCancelledError } from '@/domain/invoice/errors';
import { summarizeInvoicePayments, type InvoicePaymentSummary } from '@/domain/payment/calculations';
import { paymentToFormDefaults, todayIsoDate } from '@/domain/payment/formMapping';
import { PaymentExceedsBalanceError } from '@/domain/payment/errors';
import { paymentFormSchemaWithMinDate, type PaymentFormOutput, type PaymentFormValues } from '@/domain/payment/validation';
import type { PaymentInput } from '@/domain/payment/types';
import type { RootStackParamList } from '@/navigation/types';
import { InvoiceCurrencyProvider, useFormatMoney } from '@/state/currencyContext';
import { useInvoiceStore, type InvoiceWithStatus } from '@/state/invoiceStore';
import { usePaymentStore } from '@/state/paymentStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'RecordPayment'>;

type LoadStatus = 'loading' | 'ready' | 'error' | 'not-found';

/**
 * Record Payment. The invoice is fixed by `route.params.invoiceId` (chosen
 * before navigating here); recording a payment never lets the user pick or
 * change which invoice it applies to. The payment summary comes from
 * `summarizeInvoicePayments` — the same centralized calculation Invoice
 * Detail's payment summary and Edit Payment use, computed here from this
 * invoice's own real payment rows. The amount field itself always starts
 * blank (see `paymentToFormDefaults`) rather than prefilled with the
 * remaining balance, so the payer has to type the actual amount instead of
 * accidentally submitting the full balance — and it's capped at that balance
 * (`summary.remaining`): an amount above it stays as typed, shows an inline
 * error, and is blocked at submit by the form schema (see
 * `domain/payment/validation.ts`).
 *
 * Restyled to match the Stitch "Record Payment" design: a Linked Invoice
 * card (real status badge + total/outstanding, from the same `detail`/
 * `summary` already loaded), `PaymentFormFields`'s card sections, and a
 * fixed bottom action bar with the "Record £X Payment" button.
 *
 * The actual form (`RecordPaymentForm`) only mounts once the invoice has
 * loaded, so its validation schema can be built with the invoice's own
 * `issueDate` as the payment date's lower bound from the very first render —
 * see `paymentFormSchemaWithMinDate` — instead of trying to reactively patch
 * a `useForm` already in flight.
 */
export function RecordPaymentScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { invoiceId } = route.params;
  const { getDetail } = useInvoiceStore();
  const { listByInvoice, create } = usePaymentStore();
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [detail, setDetail] = useState<InvoiceWithStatus | null>(null);
  const [summary, setSummary] = useState<InvoicePaymentSummary | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStatus('loading');
      try {
        const found = await getDetail(invoiceId);
        if (cancelled) {
          return;
        }
        if (!found) {
          setStatus('not-found');
          return;
        }
        const payments = await listByInvoice(invoiceId);
        if (cancelled) {
          return;
        }
        const paymentSummary = summarizeInvoicePayments(found.totals.grandTotal, payments);
        setDetail(found);
        setSummary(paymentSummary);
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  if (status === 'loading') {
    return (
      <View style={styles.centered} testID="record-payment-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'not-found') {
    return (
      <View style={styles.centered} testID="record-payment-not-found">
        <Text style={styles.errorText}>This invoice no longer exists.</Text>
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  if (status === 'error' || !detail || !summary) {
    return (
      <View style={styles.centered} testID="record-payment-error">
        <Text style={styles.errorText}>Couldn't load this invoice.</Text>
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  if (detail.status === 'free') {
    return (
      <View style={styles.centered} testID="record-payment-free">
        <Text style={styles.paidTitle} accessibilityRole="header">
          This invoice is free
        </Text>
        <Text style={styles.paidBody}>
          {`${detail.invoice.invoiceNumber} has a total of 0, so there's nothing to pay and no payments can be recorded on it.`}
        </Text>
        <ActionButton
          label="View invoice"
          onPress={() => navigation.navigate('InvoiceDetail', { invoiceId })}
          testID="record-payment-view-invoice"
        />
      </View>
    );
  }

  if (detail.status === 'cancelled') {
    return (
      <View style={styles.centered} testID="record-payment-cancelled">
        <Text style={styles.paidTitle} accessibilityRole="header">
          This invoice is cancelled
        </Text>
        <Text style={styles.paidBody}>
          {`${detail.invoice.invoiceNumber} was cancelled, so no new payments can be recorded on it. Any payments already recorded are kept.`}
        </Text>
        <ActionButton
          label="View invoice"
          onPress={() => navigation.navigate('InvoiceDetail', { invoiceId })}
          testID="record-payment-view-invoice"
        />
      </View>
    );
  }

  if (summary.remaining <= 0) {
    // Nothing left to collect (BUG-16): explain it instead of offering a form
    // that can only fail. Every entry point (invoice pickers included) lands here.
    return (
      <InvoiceCurrencyProvider currency={detail.invoice.currency}>
        <FullyPaidState navigation={navigation} invoiceId={invoiceId} detail={detail} summary={summary} />
      </InvoiceCurrencyProvider>
    );
  }

  return (
    <InvoiceCurrencyProvider currency={detail.invoice.currency}>
      <RecordPaymentForm
        navigation={navigation}
        invoiceId={invoiceId}
        detail={detail}
        summary={summary}
        create={create}
      />
    </InvoiceCurrencyProvider>
  );
}

function FullyPaidState({
  navigation,
  invoiceId,
  detail,
  summary,
}: {
  navigation: Props['navigation'];
  invoiceId: string;
  detail: InvoiceWithStatus;
  summary: InvoicePaymentSummary;
}) {
  const styles = useStyles();
  const formatMoney = useFormatMoney();
  return (
    <View style={styles.centered} testID="record-payment-fully-paid">
      <Text style={styles.paidTitle} accessibilityRole="header">
        This invoice is fully paid
      </Text>
      <Text style={styles.paidBody}>
        {`${detail.invoice.invoiceNumber} has no balance left to collect — ${formatMoney(summary.amountPaid)} received of ${formatMoney(summary.grandTotal)}.`}
      </Text>
      {summary.overpaid > 0 && (
        <Text style={styles.paidBody}>{`It's overpaid by ${formatMoney(summary.overpaid)}.`}</Text>
      )}
      <ActionButton
        label="View invoice"
        onPress={() => navigation.navigate('InvoiceDetail', { invoiceId })}
        testID="record-payment-view-invoice"
      />
    </View>
  );
}

function RecordPaymentForm({
  navigation,
  invoiceId,
  detail,
  summary,
  create,
}: {
  navigation: Props['navigation'];
  invoiceId: string;
  detail: InvoiceWithStatus;
  summary: InvoicePaymentSummary;
  create: (input: PaymentInput) => Promise<unknown>;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const formatMoney = useFormatMoney();
  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<PaymentFormValues, unknown, PaymentFormOutput>({
    resolver: zodResolver(paymentFormSchemaWithMinDate(detail.invoice.issueDate, summary.remaining)),
    defaultValues: paymentToFormDefaults(null),
  });

  const liveAmount = useWatch({ control, name: 'amount' });

  const handleFullPay = () => {
    setValue('amount', String(summary.remaining), { shouldValidate: true, shouldDirty: true });
    setValue('paymentDate', todayIsoDate(), { shouldValidate: true, shouldDirty: true });
  };

  const handleHalfPay = () => {
    setValue('amount', String(Math.round((summary.remaining / 2) * 100) / 100), {
      shouldValidate: true,
      shouldDirty: true,
    });
    setValue('paymentDate', todayIsoDate(), { shouldValidate: true, shouldDirty: true });
  };

  const onSubmit = handleSubmit(async (values) => {
    try {
      await create({
        invoiceId,
        invoiceNumber: detail.invoice.invoiceNumber,
        customerId: detail.invoice.customerId,
        customerName: detail.invoice.customerName,
        amount: values.amount,
        paymentDate: values.paymentDate,
        method: values.method,
        reference: values.reference,
        notes: values.notes,
      });
      toast.success(`Payment recorded for invoice ${detail.invoice.invoiceNumber}`);
      navigation.popToTop();
      navigation.navigate('InvoiceDetail', { invoiceId });
    } catch (error) {
      if (error instanceof InvoiceCancelledError) {
        toast.error({ title: 'Payment not recorded', message: error.message });
        return;
      }
      if (error instanceof PaymentExceedsBalanceError) {
        // The balance changed since this screen opened (e.g. paid elsewhere) — nothing was saved, and retrying can't help.
        toast.error({ title: 'Payment not recorded', message: error.message });
        return;
      }
      toast.error({ title: "Couldn't save", message: 'This payment could not be recorded. Please try again.' });
    }
  });

  const parsedAmount = typeof liveAmount === 'string' ? Number(liveAmount.trim()) : NaN;
  const amountLabel = formatMoney(Number.isFinite(parsedAmount) ? parsedAmount : 0);

  return (
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="record-payment-screen"
      footer={
        <BottomActionBar
          primary={{
            label: isSubmitting ? 'Saving…' : `Record ${amountLabel} Payment`,
            icon: 'check',
            onPress: onSubmit,
            disabled: isSubmitting,
            testID: 'save-payment',
          }}
        />
      }
    >
      {/* Linked Invoice card */}
      <View style={styles.headerCard}>
        <View style={styles.headerTopRow}>
          <Text style={styles.invoiceNumber}>{detail.invoice.invoiceNumber}</Text>
          <InvoiceStatusBadge status={detail.status} />
        </View>
        <View style={styles.customerRow}>
          <View style={styles.customerIcon}>
            <Feather name="briefcase" size={14} color={colors.primary} />
          </View>
          <Text style={styles.customerName}>
            {detail.invoice.customerName}
          </Text>
        </View>
        <View style={styles.balanceGrid}>
          <View>
            <Text style={styles.balanceLabel}>Total Invoiced</Text>
            <Text style={styles.balanceValue}>{formatMoney(summary.grandTotal)}</Text>
          </View>
          <View style={styles.balanceRight}>
            <Text style={[styles.balanceLabel, summary.remaining > 0 && styles.balanceLabelDue]}>
              {summary.overpaid > 0 ? 'Overpaid' : 'Outstanding Balance'}
            </Text>
            <Text style={[styles.balanceValue, summary.remaining > 0 && styles.balanceValueDue]}>
              {formatMoney(summary.overpaid > 0 ? summary.overpaid : summary.remaining)}
            </Text>
          </View>
        </View>
      </View>

      <PaymentSummaryCard summary={summary} testID="record-payment-summary" />

      <PaymentFormFields
        control={control}
        errors={errors}
        minPaymentDate={detail.invoice.issueDate}
        onFullPay={handleFullPay}
        onHalfPay={handleHalfPay}
        maxAmount={summary.remaining}
      />
    </KeyboardAvoidingScreen>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { color: colors.danger, fontWeight: '600' },
  paidTitle: { fontSize: 17, fontWeight: '700', color: colors.text, textAlign: 'center' },
  paidBody: { fontSize: 14, color: colors.textMuted, textAlign: 'center' },

  headerCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  invoiceNumber: { fontSize: 17, fontWeight: '700', color: colors.text },
  customerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customerIcon: { width: 26, height: 26, borderRadius: 8, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  customerName: { fontSize: 13, fontWeight: '600', color: colors.text, flexShrink: 1 },
  balanceGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 10,
  },
  balanceRight: { alignItems: 'flex-end' },
  balanceLabel: { fontSize: 11, color: colors.textMuted },
  balanceLabelDue: { color: colors.danger },
  balanceValue: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 2 },
  balanceValueDue: { color: colors.danger, fontWeight: '700' },
}));

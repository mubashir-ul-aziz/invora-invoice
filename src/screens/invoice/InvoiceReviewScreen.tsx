import { Feather } from '@expo/vector-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { useRequireBusinessProfile } from '@/components/business/useRequireBusinessProfile';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { InvoiceDetailsFormFields } from '@/components/invoice/InvoiceDetailsFormFields';
import { InvoiceLineRow } from '@/components/invoice/InvoiceLineRow';
import { InvoicePaymentMethodsCard } from '@/components/invoice/InvoicePaymentMethodsCard';
import { InvoiceTotalsSummary } from '@/components/invoice/InvoiceTotalsSummary';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { InvoiceLimitModal } from '@/components/subscription/InvoiceLimitModal';
import { paymentTermsDaysFromText, previewNextInvoiceNumber } from '@/domain/business/types';
import { calculateInvoiceTotals, calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
import { InvoiceCancelledError, InvoiceTotalBelowPaidError } from '@/domain/invoice/errors';
import { NumericLimitError } from '@/domain/shared/numericLimits';
import { logInvoiceSaveFailure } from '@/domain/invoice/saveDiagnostics';
import { addDaysIso, formValuesToInvoiceDetails, invoiceToDetailsFormDefaults } from '@/domain/invoice/formMapping';
import {
  invoiceDetailsFormSchema,
  type InvoiceDetailsFormOutput,
  type InvoiceDetailsFormValues,
} from '@/domain/invoice/validation';
import { toCustomerSnapshot } from '@/domain/invoice/partySnapshot';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { effectiveSelection, paymentMethodsToSave, toggleSelection } from '@/domain/paymentMethod/selection';
import { MAX_PAYMENT_METHODS_PER_INVOICE } from '@/domain/paymentMethod/types';
import { InvoiceLimitError } from '@/domain/subscription/invoiceAccess';
import { PLAN_CONFIG } from '@/domain/subscription/plans';
import { getInvoiceTypeDefinition } from '@/domain/invoiceType/invoiceTypeRegistry';
import type { RootStackParamList } from '@/navigation/types';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { InvoiceCurrencyProvider, useInvoiceFormatMoney } from '@/state/currencyContext';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { useInvoiceStore } from '@/state/invoiceStore';
import { usePaymentMethodStore } from '@/state/paymentMethodStore';
import { toast } from '@/state/toastStore';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'InvoiceReview'>;

/**
 * Invoice Review — the final step for create/edit/duplicate alike, branching
 * only on `invoiceDraftStore.mode`. Totals are computed once, by
 * `domain/invoice/calculations.ts`, and rendered by `InvoiceTotalsSummary` —
 * never summed here.
 *
 * Restyled to match the Stitch "Invoice Review" design: a Step 3 of 3
 * progress bar, a draft-number header card, an embedded customer card, a
 * "Payment & Timing" card wrapping the real issue/due date pickers, a Line
 * Items preview, the totals card, a collapsible Notes & Terms section, and a
 * sticky Save footer.
 */
export function InvoiceReviewScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const draft = useInvoiceDraftStore();
  const { create, update, getById } = useInvoiceStore();
  const { profile, load: loadProfile } = useBusinessProfileStore();
  const requireBusiness = useRequireBusinessProfile(navigation);
  const formatMoney = useInvoiceFormatMoney(draft.currency);
  const [existingInvoiceNumber, setExistingInvoiceNumber] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(true);
  const [limitError, setLimitError] = useState<InvoiceLimitError | null>(null);
  const paymentMethodStore = usePaymentMethodStore();
  const selectedPaymentMethodIds = effectiveSelection(paymentMethodStore.methods, draft.paymentMethodIds);

  // Loaded on open, and again whenever this screen comes back into view, so methods added or edited via "Manage"
  // show up at once.
  useEffect(() => {
    const reload = () => void usePaymentMethodStore.getState().load();
    reload();
    return navigation.addListener?.('focus', reload);
  }, [navigation]);

  const togglePaymentMethod = (id: string) => {
    const next = toggleSelection(selectedPaymentMethodIds, id);
    if (!next) {
      toast.error({
        title: `Up to ${MAX_PAYMENT_METHODS_PER_INVOICE} payment methods`,
        message: `An invoice shows at most ${MAX_PAYMENT_METHODS_PER_INVOICE} payment methods. Untick one first.`,
      });
      return;
    }
    draft.setPaymentMethodIds(next);
  };

  useEffect(() => {
    loadProfile();
    if (draft.mode === 'edit' && draft.editingInvoiceId) {
      getById(draft.editingInvoiceId).then((invoice) => setExistingInvoiceNumber(invoice?.invoiceNumber ?? null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.mode, draft.editingInvoiceId]);

  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<InvoiceDetailsFormValues, unknown, InvoiceDetailsFormOutput>({
    resolver: zodResolver(invoiceDetailsFormSchema),
    defaultValues: invoiceToDetailsFormDefaults(draft),
  });

  // "Net N" / "Due on receipt" terms keep the due date in step with the invoice date (M-16): moving the invoice
  // date moves the due date with it. Free-form terms leave the due date alone.
  const watchedIssueDate = useWatch({ control, name: 'issueDate' });
  const previousIssueDate = useRef(watchedIssueDate);
  useEffect(() => {
    if (previousIssueDate.current === watchedIssueDate) {
      return;
    }
    previousIssueDate.current = watchedIssueDate;
    const termsDays = paymentTermsDaysFromText(getValues('terms'));
    if (termsDays != null && typeof watchedIssueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(watchedIssueDate)) {
      setValue('dueDate', addDaysIso(watchedIssueDate, termsDays), { shouldValidate: true });
    }
  }, [watchedIssueDate, getValues, setValue]);

  const totals = calculateInvoiceTotals(draft.items.map(toLineCalcInput), draft.invoiceTypeId);

  const invoiceNumberLabel =
    draft.mode === 'edit'
      ? existingInvoiceNumber
      : profile
        ? previewNextInvoiceNumber(profile.invoicePrefix, profile.nextInvoiceNumber)
        : null;

  // `isSubmitting` only disables the button after a re-render; two taps in the same frame would both start a save.
  // This ref blocks the second one synchronously, so a quick double tap can't issue the invoice twice.
  const savingRef = useRef(false);

  const onSubmit = handleSubmit(async (values) => {
    const details = formValuesToInvoiceDetails(values);
    if (!draft.customer) {
      toast.error({ title: "Couldn't save", message: 'No customer is selected for this invoice.' });
      return;
    }
    if (savingRef.current) {
      return;
    }
    savingRef.current = true;
    let saved: Awaited<ReturnType<typeof create>>;
    try {
      // The ticked methods, frozen now; undefined on an edit whose ticks weren't changed (keeps what it was issued with).
      const paymentMethods = paymentMethodsToSave({
        mode: draft.mode,
        methods: usePaymentMethodStore.getState().methods,
        draftIds: draft.paymentMethodIds,
        touched: draft.paymentMethodsTouched,
      });
      saved =
        draft.mode === 'edit' && draft.editingInvoiceId
          ? await update(draft.editingInvoiceId, { ...details, items: draft.items, ...(paymentMethods ? { paymentMethods } : {}) })
          : await create({
              paymentMethods,
              customerId: draft.customer.id,
              customerName: draft.customer.name,
              customerSnapshot: toCustomerSnapshot(draft.customer),
              invoiceTypeId: draft.invoiceTypeId,
              ...details,
              // A duplicate keeps its source invoice's currency; a new invoice takes the business's (see `invoiceStore.create`).
              currency: draft.currency ?? undefined,
              items: draft.items,
            });
    } catch (error) {
      savingRef.current = false;
      if (error instanceof InvoiceLimitError) {
        // The authoritative monthly-limit check (see `invoiceStore.create`). Nothing was saved and no invoice
        // number was used; the draft is kept, so after upgrading the user can come back and save it.
        setLimitError(error);
        return;
      }
      if (error instanceof InvoiceCancelledError) {
        toast.error({ title: 'Invoice is cancelled', message: error.message });
        return;
      }
      if (error instanceof InvoiceTotalBelowPaidError) {
        // M-15: nothing was saved; the draft is kept so the user can adjust the items.
        toast.error({
          title: 'Total is below payments',
          message: `This invoice already has ${formatMoney(error.amountPaid)} in payments, so its total can't be less than that. Adjust the items, or edit or delete a payment first.`,
        });
        return;
      }
      if (error instanceof NumericLimitError) {
        // Totals over the app's money limit (BUG-06) — retrying can't help, so say what to change. Nothing was saved.
        toast.error({ title: 'Amount too large', message: error.message });
        return;
      }
      // The cause is logged by the store (`logInvoiceSaveFailure`) without any invoice or customer details.
      toast.error({
        title: "Couldn't save",
        message: 'This invoice could not be saved. Your items are still here, so you can try again.',
      });
      return;
    }
    // Saved. Everything below is navigation only and must never report the save as failed: a "Couldn't save"
    // here would invite a retry that issues the same invoice twice.
    const wasEdit = draft.mode === 'edit';
    draft.reset();
    savingRef.current = false;
    toast.success(wasEdit ? `Invoice ${saved.invoiceNumber} updated` : `Invoice ${saved.invoiceNumber} created`);
    try {
      navigation.popToTop();
      navigation.navigate('InvoiceDetail', { invoiceId: saved.id });
    } catch (error) {
      logInvoiceSaveFailure('after-save', error);
    }
  });

  // A new invoice (create/duplicate) needs saved business details — the same check every "create invoice" entry
  // point makes, repeated here so reaching this screen another way can't skip it. Editing an existing invoice doesn't.
  const handleSave = () => {
    if (draft.mode === 'edit') {
      void onSubmit();
      return;
    }
    requireBusiness(() => void onSubmit());
  };

  return (
    <InvoiceCurrencyProvider currency={draft.currency}>
    <KeyboardAvoidingScreen
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="invoice-review-screen"
      footer={
        <BottomActionBar
          primary={{
            label: isSubmitting ? 'Saving…' : `Save & Issue Invoice (${formatMoney(totals.grandTotal)})`,
            icon: 'send',
            onPress: handleSave,
            disabled: isSubmitting,
            testID: 'save-invoice',
          }}
        />
      }
    >
      {/* Step tracker */}
      <View style={styles.stepBar}>
        <View style={styles.stepTopRow}>
          <Text style={styles.stepLabel}>Step 3 of 3 · Final Check</Text>
          <Text style={styles.stepReadyLabel}>Ready to issue</Text>
        </View>
        <View style={styles.stepProgressRow}>
          <View style={[styles.stepSegment, styles.stepSegmentDone]} />
          <View style={[styles.stepSegment, styles.stepSegmentDone]} />
          <View style={[styles.stepSegment, styles.stepSegmentDone]} />
        </View>
      </View>

      {/* Header banner: invoice number + embedded customer card */}
      <View style={styles.card}>
        <View style={styles.headerTopRow}>
          <View style={styles.flexShrink}>
            <View style={styles.draftBadge}>
              <View style={styles.draftBadgeDot} />
              <Text style={styles.draftBadgeText}>DRAFT</Text>
            </View>
            {!!invoiceNumberLabel && (
              <View style={styles.numberRow} testID="review-invoice-number">
                <Text style={styles.numberText}>{invoiceNumberLabel}</Text>
              </View>
            )}
            <Text style={styles.numberCaption}>
              {draft.mode === 'edit' ? 'Existing invoice number' : 'Next number, reserved on save'}
            </Text>
          </View>
          <View style={styles.headerIcon}>
            <Feather name="file-text" size={24} color={colors.primary} />
          </View>
        </View>

        <View style={styles.customerTile}>
          <View style={styles.flexShrink}>
            <View style={styles.customerNameRow}>
              <Text style={styles.customerName}>
                {draft.customer?.name ?? '—'}
              </Text>
            </View>
            {!!draft.customer?.address && (
              <Text style={styles.customerDetail}>
                {draft.customer.address}
              </Text>
            )}
            {!!draft.customer?.email && (
              <View style={styles.customerDetailRow}>
                <Feather name="mail" size={12} color={colors.textMuted} />
                <Text style={styles.customerDetail}>
                  {draft.customer.email}
                </Text>
              </View>
            )}
          </View>
        </View>
        <View style={styles.pricingMethodRow}>
          <Text style={styles.pricingMethodLabel}>Pricing Method</Text>
          <Text style={styles.pricingMethodText}>{getInvoiceTypeDefinition(draft.invoiceTypeId).label}</Text>
        </View>
      </View>

      {/* Payment & Timing */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Payment &amp; Timing</Text>
        </View>
        <InvoiceDetailsFormFields control={control} errors={errors} section="dates" />
      </View>

      {/* Line Items preview */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <Text style={styles.cardTitle}>Items Billed ({draft.items.length})</Text>
          <ActionButton label="Review details" onPress={() => navigation.navigate('CreateInvoiceItems')} testID="action-edit-items" />
        </View>
        <View style={styles.itemsList}>
          {draft.items.map((line, index) => {
            const calc = calculateLineTotal(toLineCalcInput(line), draft.invoiceTypeId);
            return (
              <InvoiceLineRow
                key={index}
                itemName={line.itemName}
                quantity={line.quantity}
                unit={line.unit}
                measurementLabel={describeLineMeasurement(draft.invoiceTypeId, line)}
                priceMode={line.priceMode}
                unitPrice={line.unitPrice}
                lineTotal={calc.lineTotal}
                discountPercent={line.discountPercent}
                taxPercent={line.taxPercent}
                testID={`review-line-${index}`}
              />
            );
          })}
        </View>
      </View>

      <InvoiceTotalsSummary totals={totals} testID="invoice-review-totals" />

      <InvoicePaymentMethodsCard
        methods={paymentMethodStore.methods}
        selectedIds={selectedPaymentMethodIds}
        onToggle={togglePaymentMethod}
        onManage={() => navigation.navigate('PaymentMethods')}
        note={
          draft.mode === 'edit' && !draft.paymentMethodsTouched
            ? 'This invoice keeps the payment details it was issued with. Changing a tick uses your current saved details.'
            : null
        }
      />

      {/* Notes & Terms — real fields, collapsible */}
      <View style={styles.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle notes and terms"
          onPress={() => setNotesOpen((v) => !v)}
          style={styles.accordionHeader}
        >
          <View style={styles.cardHeaderRow}>
            <Feather name="file-text" size={16} color={colors.primary} />
            <Text style={styles.cardTitle}>Notes &amp; Payment Terms</Text>
          </View>
          <Feather name={notesOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
        </Pressable>
        {notesOpen && (
          <View style={styles.accordionBody}>
            <InvoiceDetailsFormFields control={control} errors={errors} section="notes" />
          </View>
        )}
      </View>
    </KeyboardAvoidingScreen>
    <InvoiceLimitModal
      visible={!!limitError}
      usage={limitError?.usage ?? null}
      planLabel={limitError ? PLAN_CONFIG[limitError.usage.plan].label : ''}
      onDismiss={() => setLimitError(null)}
      onUpgrade={() => {
        setLimitError(null);
        navigation.navigate('Pricing');
      }}
      testID="invoice-review-limit-modal"
    />
    </InvoiceCurrencyProvider>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  flexShrink: { flexShrink: 1, minWidth: 0 },

  stepBar: { gap: 6 },
  stepTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepLabel: { fontSize: 12, fontWeight: '700', color: colors.text },
  stepReadyLabel: { fontSize: 12, fontWeight: '600', color: colors.primary },
  stepProgressRow: { flexDirection: 'row', gap: 6 },
  stepSegment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.border },
  stepSegmentDone: { backgroundColor: colors.primary },

  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 14,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.text },

  headerTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  draftBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.background,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 6,
  },
  draftBadgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary },
  draftBadgeText: { fontSize: 10, fontWeight: '700', color: colors.primary, letterSpacing: 0.4 },
  numberRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  numberText: { fontSize: 22, fontWeight: '700', color: colors.text, letterSpacing: -0.4 },
  numberCaption: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },

  customerTile: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: colors.background,
    borderRadius: 12,
    padding: 12,
  },
  customerNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  customerName: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 1 },
  customerDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  customerDetail: { fontSize: 12, color: colors.textMuted, marginTop: 2, flexShrink: 1 },
  pricingMethodRow: { flexDirection: 'row', justifyContent: 'space-between' },
  pricingMethodLabel: { fontSize: 12, color: colors.textMuted },
  pricingMethodText: { fontSize: 12, fontWeight: '600', color: colors.text },

  itemsList: { gap: 8 },

  accordionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  accordionBody: { gap: 12, marginTop: 2 },

}));

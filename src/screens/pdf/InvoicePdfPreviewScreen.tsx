import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { InvoiceTotalsSummary } from '@/components/invoice/InvoiceTotalsSummary';
import { useStatusColors } from '@/components/invoice/InvoiceStatusBadge';
import {
  PdfLineItemRow,
  PDF_ITEM_CELL_WIDTH,
  PDF_ITEM_ROW_WITH_NOTE_HEIGHT,
  PDF_ROW_NUMBER_CELL_WIDTH,
  pdfItemCellWidth,
} from '@/components/pdf/PdfLineItemRow';
import { PaymentSummaryCard } from '@/components/payment/PaymentSummaryCard';
import { TemplatePreview } from '@/components/settings/TemplateCard';
import { getReviewService } from '@/data/container';
import { formatCurrency } from '@/domain/business/currency';
import { INVOICE_TEMPLATE_OPTIONS, type InvoiceTemplate } from '@/domain/business/types';
import type { InvoiceStatus } from '@/domain/invoice/types';
import { getPdfItemColumnsForItems } from '@/domain/pdf/itemColumns';
import { logPdfDiagnostic, PDF_GENERATION_FAILED_MESSAGE } from '@/domain/pdf/pdfErrors';
import type { RootStackParamList } from '@/navigation/types';
import { usePdfStore } from '@/state/pdfStore';
import { toast } from '@/state/toastStore';
import { makeStyles, makeThemed, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'InvoicePdfPreview'>;

/**
 * "Invoice PDF Preview" + "Invoice Sharing" (Phase 9), folded into one
 * screen — reached from Invoice Detail's "Share / PDF" action. The visual
 * preview below is a native re-rendering of the exact same `InvoicePdfData`
 * the real PDF is generated from (same totals/payment-summary components
 * Invoice Detail already uses, same resolved item columns) — not a
 * pixel-perfect mirror of each template's PDF styling, which only the
 * generated PDF itself shows (see "Preview PDF" below and the known
 * limitations in IMPLEMENTATION_STATUS.md).
 *
 * Restyled to match the Stitch "PDF Preview & Sharing" design: a header
 * context strip (status pill, customer, total), a template grid reusing
 * `TemplatePreview`'s real per-template swatch (from the Invoice Templates
 * screen), a "Quick Dispatch" grid for WhatsApp/Email, and a sticky bottom
 * Preview/Share bar. The Email tile only appears when an email app is
 * available on the device.
 *
 * There are no invoice links: invoices live only on this device, so a link
 * could never open for a customer. WhatsApp sends the PDF file through the
 * same OS share sheet as Share PDF, because a WhatsApp URL can only carry text.
 */
export function InvoicePdfPreviewScreen({ navigation, route }: Props) {
  const { STATUS_BACKGROUND, STATUS_TEXT } = useStatusColors();
  const { colors } = useTheme();
  const styles = useStyles();
  const { invoiceId } = route.params;
  const {
    status,
    error,
    data,
    loadForInvoice,
    setTemplate,
    retry,
    previewPdf,
    sharePdf,
    shareViaEmail,
    isEmailAvailable,
    pdfUnavailableMessage,
  } = usePdfStore();
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadForInvoice(invoiceId);
      const available = await isEmailAvailable();
      if (!cancelled) {
        setEmailAvailable(available);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  const runAction = async (name: string, action: () => Promise<void>, failureMessage: string) => {
    setBusyAction(name);
    try {
      await action();
      if (name !== 'preview') {
        // Counts toward the one-time Rate Metriqo prompt. Never blocks or fails the share.
        getReviewService().onInvoiceShared().catch(() => undefined);
      }
    } catch (err) {
      logPdfDiagnostic(`PDF ${name} action failed`, err);
      toast.error({ title: "Couldn't complete this action", message: failureMessage });
    } finally {
      setBusyAction(null);
    }
  };

  if (status === 'loading' || status === 'idle') {
    return (
      <View style={styles.centered} testID="pdf-preview-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'not-found') {
    return (
      <View style={styles.centered} testID="pdf-preview-not-found">
        <Text style={styles.errorText}>This invoice no longer exists.</Text>
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  if (status === 'error' || !data) {
    return (
      <View style={styles.centered} testID="pdf-preview-error">
        <Text style={styles.errorTitle} accessibilityRole="header">
          Couldn&apos;t create the PDF
        </Text>
        {/* Always the store's friendly message — never a raw exception (BUG-12). */}
        <Text style={styles.errorBody}>{error ?? PDF_GENERATION_FAILED_MESSAGE}</Text>
        <ActionButton label="Try again" onPress={() => retry()} testID="pdf-preview-retry" />
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  // The same columns the generated PDF prints: none that no line filled in.
  const columns = getPdfItemColumnsForItems(data.fieldConfig, data.items, data.currency);
  // A note line ("Total price") makes a row taller; every row and its pinned row number then share one fixed
  // height so the two stay lined up.
  const rowHeight = data.items.some((item) => columns.some((column) => column.renderNote?.(item)))
    ? PDF_ITEM_ROW_WITH_NOTE_HEIGHT
    : undefined;
  const statusKey = data.statusLabel.toLowerCase() as InvoiceStatus;
  const statusBg = STATUS_BACKGROUND[statusKey] ?? colors.background;
  const statusFg = STATUS_TEXT[statusKey] ?? colors.textMuted;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} testID="pdf-preview-screen">
        {/* Web (H-03): no PDF file can be made, so say so up front instead of offering actions that freeze the tab. */}
        {!!pdfUnavailableMessage && (
          <View style={styles.unavailableBanner} testID="pdf-unavailable-banner" accessibilityRole="alert">
            <Feather name="smartphone" size={16} color={colors.primary} />
            <Text style={styles.unavailableText}>{pdfUnavailableMessage}</Text>
          </View>
        )}
        {/* Header context strip */}
        <View style={styles.headerStrip}>
          <View style={styles.headerTopRow}>
            <Text style={styles.headerNumber}>{data.invoiceNumber}</Text>
            <Text style={styles.headerTotal}>{formatCurrency(data.totals.grandTotal, data.currency)}</Text>
          </View>
          <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
            <View style={[styles.statusDot, { backgroundColor: statusFg }]} />
            <Text style={[styles.statusPillText, { color: statusFg }]}>{data.statusLabel}</Text>
          </View>
          <View style={styles.recipientBar}>
            <View style={styles.recipientLeft}>
              <View style={styles.recipientIcon}>
                <Feather name="briefcase" size={14} color={colors.primary} />
              </View>
              <View style={styles.flexShrink}>
                <Text style={styles.recipientName} numberOfLines={1}>
                  {data.customer.name}
                </Text>
                {!!data.customer.email && (
                  // The full email, wrapping onto a second line if it must, never cut off with "…" (L-08).
                  <Text style={styles.recipientDetail} testID="pdf-preview-customer-email">
                    {data.customer.email}
                  </Text>
                )}
              </View>
            </View>
            {!!data.dueDate && <Text style={styles.recipientDue}>Due {formatDate(data.dueDate)}</Text>}
          </View>
        </View>

        {/* Template selector */}
        <View style={styles.templateSection}>
          <View style={styles.templateHeaderRow}>
            <Text style={styles.sectionTitle}>Invoice PDF Template</Text>
            <View style={styles.activeTemplateBadge}>
              <Text style={styles.activeTemplateBadgeText}>
                Active: {INVOICE_TEMPLATE_OPTIONS.find((o) => o.value === data.template)?.label ?? data.template}
              </Text>
            </View>
          </View>
          <View style={styles.templateGrid}>
            {INVOICE_TEMPLATE_OPTIONS.map((option) => {
              const selected = data.template === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected }}
                  testID={`pdf-template-picker-${option.value}`}
                  onPress={() => setTemplate(option.value as InvoiceTemplate)}
                  style={({ pressed }) => [styles.templateCard, selected && styles.templateCardSelected, pressed && styles.pressed]}
                >
                  {selected && (
                    <View style={styles.templateCheck}>
                      <Feather name="check" size={11} color={colors.primaryText} />
                    </View>
                  )}
                  <TemplatePreview template={option.value} />
                  <Text style={[styles.templateLabel, selected && styles.templateLabelSelected]}>{option.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* PDF paper preview */}
        <View style={styles.paperStage}>
          <View style={styles.paper}>
            <View style={styles.headerRow}>
              {!!data.logoDataUri && (
                <Image source={{ uri: data.logoDataUri }} style={styles.logo} resizeMode="contain" />
              )}
              <View style={styles.headerText}>
                <Text style={styles.businessName}>{data.business.businessName}</Text>
                {!!data.business.address && <Text style={styles.muted}>{data.business.address}</Text>}
                {!!data.business.phone && <Text style={styles.muted}>{data.business.phone}</Text>}
                {!!data.business.email && <Text style={styles.muted}>{data.business.email}</Text>}
              </View>
            </View>
            <View style={styles.accentDivider} />
            <SummaryRow label="Status" value={data.statusLabel} />
            <SummaryRow label="Invoice date" value={formatDate(data.issueDate)} />
            {!!data.dueDate && <SummaryRow label="Due date" value={formatDate(data.dueDate)} />}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Items</Text>
              {/* Unit price and total sit to the right of the visible columns on a phone (QA BUG-09). */}
              <Text style={styles.scrollHint} testID="pdf-preview-items-scroll-hint">
                Swipe the table sideways to see prices and totals.
              </Text>
              <View style={styles.itemsTableRow}>
                {/*
                  Row numbers live outside the horizontal ScrollView below, so
                  this column stays pinned to the left edge while the rest of
                  the table scrolls sideways underneath it — the sticky effect
                  RN's ScrollView has no built-in support for otherwise.
                */}
                <View style={styles.itemsRowNumberColumn}>
                  <View style={styles.itemsHeaderRow}>
                    <Text style={[styles.itemsHeaderCell, styles.itemsRowNumberCell]}>#</Text>
                  </View>
                  {data.items.map((item, index) => (
                    <View key={item.id} style={[styles.itemsRowNumberBody, rowHeight != null && { height: rowHeight }]}>
                      <Text style={[styles.itemsRowNumberValue, styles.itemsRowNumberCell]} numberOfLines={1}>
                        {index + 1}
                      </Text>
                    </View>
                  ))}
                </View>
                {/*
                  Every item stays on one row (`PdfLineItemRow`'s fixed-width cells,
                  no wrapping) — this horizontal ScrollView is what keeps the table
                  readable on a narrow phone instead of squeezing or wrapping
                  columns: it scrolls sideways for the extra columns a pricing
                  method with more fields (e.g. Volume) adds, rather than breaking
                  a line item across multiple visual rows.
                */}
                <ScrollView horizontal showsHorizontalScrollIndicator testID="pdf-preview-items-scroll">
                  <View>
                    <View style={styles.itemsHeaderRow}>
                      {columns.map((column) => (
                        <Text
                          key={column.key}
                          style={[
                            styles.itemsHeaderCell,
                            { width: pdfItemCellWidth(column) },
                            column.align === 'right' && styles.itemsHeaderCellRight,
                          ]}
                        >
                          {column.label}
                        </Text>
                      ))}
                    </View>
                    {data.items.map((item) => (
                      <PdfLineItemRow
                        key={item.id}
                        item={item}
                        columns={columns}
                        currency={data.currency}
                        height={rowHeight}
                        testID={`pdf-preview-line-${item.id}`}
                      />
                    ))}
                  </View>
                </ScrollView>
              </View>
            </View>

            <InvoiceTotalsSummary totals={data.totals} testID="pdf-preview-totals" />
            <PaymentSummaryCard summary={data.payment} testID="pdf-preview-payment-summary" />

            {!!data.notes && (
              <View style={styles.textBlock}>
                <Text style={styles.sectionTitle}>Notes</Text>
                <Text style={styles.muted}>{data.notes}</Text>
              </View>
            )}
            {!!data.terms && (
              <View style={styles.textBlock}>
                <Text style={styles.sectionTitle}>Terms</Text>
                <Text style={styles.muted}>{data.terms}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Quick Dispatch grid — only where a PDF file can actually be made */}
        {!pdfUnavailableMessage && (
        <View style={styles.dispatchSection}>
          <Text style={styles.sectionTitle}>Quick Dispatch &amp; Share</Text>
          <View style={styles.dispatchGrid}>
            <DispatchTile
              icon="message-circle"
              label="WhatsApp"
              caption="Send the PDF"
              tone="tertiary"
              disabled={!!busyAction}
              onPress={() => runAction('whatsapp', sharePdf, 'The PDF could not be shared.')}
              testID="pdf-action-whatsapp"
            />
            {emailAvailable && (
              <DispatchTile
                icon="mail"
                label="Email PDF"
                caption={data.recipientEmail ?? 'Attach & send'}
                tone="primary"
                disabled={!!busyAction}
                onPress={() => runAction('email', shareViaEmail, 'No email app is available on this device.')}
                testID="pdf-action-email"
              />
            )}
          </View>
        </View>
        )}
      </ScrollView>

      {/* Sticky bottom action bar */}
      {!pdfUnavailableMessage && (
      <View style={styles.footer}>
        <View style={styles.footerShareWrap}>
          <ActionButton
            label="Share PDF"
            icon="share"
            disabled={!!busyAction}
            onPress={() => runAction('share', sharePdf, 'The PDF could not be shared.')}
            testID="pdf-action-share"
          />
        </View>
        <View style={styles.footerPrimaryWrap}>
          <ActionButton
            label="Preview PDF"
            icon="eye"
            variant="primary"
            disabled={!!busyAction}
            onPress={() => runAction('preview', previewPdf, 'The PDF could not be opened for preview.')}
            testID="pdf-action-preview"
          />
        </View>
      </View>
      )}
    </View>
  );
}

function DispatchTile({
  icon,
  label,
  caption,
  tone,
  disabled,
  onPress,
  testID,
}: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  caption: string;
  tone: 'tertiary' | 'primary';
  disabled?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const styles = useStyles();
  const toneStyle = useToneStyles()[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.dispatchTile, pressed && styles.pressed, disabled && styles.dispatchTileDisabled]}
    >
      <View style={[styles.dispatchIcon, { backgroundColor: toneStyle.bg }]}>
        <Feather name={icon} size={18} color={toneStyle.fg} />
      </View>
      <View style={styles.flexShrink}>
        <Text style={styles.dispatchLabel} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.dispatchCaption} numberOfLines={1}>
          {caption}
        </Text>
      </View>
    </Pressable>
  );
}

const useToneStyles = makeThemed(
  (colors): Record<'tertiary' | 'primary', { bg: string; fg: string }> => ({
    tertiary: { bg: colors.tintGreen, fg: colors.onTintGreen },
    primary: { bg: colors.tintNavy, fg: colors.primary },
  }),
);

function SummaryRow({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function formatDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(date.getTime()) ? isoDate : date.toLocaleDateString();
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 16, paddingBottom: 24 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { color: colors.danger, fontWeight: '600', textAlign: 'center' },
  errorTitle: { color: colors.text, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  errorBody: { color: colors.textMuted, fontSize: 14, textAlign: 'center' },
  pressed: { opacity: 0.8 },
  flexShrink: { flexShrink: 1, minWidth: 0 },

  headerStrip: { backgroundColor: colors.surface, borderRadius: 16, padding: 14, gap: 8 },
  headerTopRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  headerNumber: { fontSize: 20, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  headerTotal: { fontSize: 18, fontWeight: '700', color: colors.primary },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  recipientBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: colors.background, borderRadius: 12, padding: 10 },
  recipientLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0 },
  recipientIcon: { width: 26, height: 26, borderRadius: 8, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  recipientName: { fontSize: 13, fontWeight: '700', color: colors.text },
  recipientDetail: { fontSize: 11, color: colors.textMuted },
  recipientDue: { fontSize: 11, color: colors.textMuted, flexShrink: 0 },

  templateSection: { gap: 10 },
  templateHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  activeTemplateBadge: { backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  activeTemplateBadgeText: { fontSize: 11, fontWeight: '700', color: colors.primaryText },
  templateGrid: { flexDirection: 'row', gap: 8 },
  templateCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 8,
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  templateCardSelected: { borderWidth: 2, borderColor: colors.primary },
  templateCheck: {
    position: 'absolute',
    top: -6,
    right: -6,
    zIndex: 1,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateLabel: { fontSize: 12, fontWeight: '600', color: colors.text, textAlign: 'center' },
  templateLabelSelected: { color: colors.primary },

  paperStage: { alignItems: 'center', backgroundColor: colors.background },
  paper: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  headerRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  logo: { width: 56, height: 56, borderRadius: 8 },
  headerText: { flex: 1, gap: 2 },
  businessName: { fontSize: 16, fontWeight: '700', color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted },
  accentDivider: { height: 3, borderRadius: 2, backgroundColor: colors.primary, opacity: 0.5, marginVertical: 2 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  summaryLabel: { fontSize: 13, color: colors.textMuted },
  summaryValue: { fontSize: 13, color: colors.text, flexShrink: 1, textAlign: 'right' },
  section: { gap: 4, marginTop: 6 },
  itemsTableRow: { flexDirection: 'row' },
  itemsRowNumberColumn: { borderRightWidth: 1, borderRightColor: colors.border },
  itemsRowNumberBody: {
    width: PDF_ROW_NUMBER_CELL_WIDTH,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    justifyContent: 'center',
  },
  itemsRowNumberValue: { fontSize: 13, color: colors.text },
  itemsRowNumberCell: { width: PDF_ROW_NUMBER_CELL_WIDTH, paddingRight: 8, textAlign: 'center' },
  itemsHeaderRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6 },
  itemsHeaderCell: {
    width: PDF_ITEM_CELL_WIDTH,
    paddingLeft: 3,
    paddingRight: 8,
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  scrollHint: { fontSize: 12, color: colors.textMuted, marginBottom: 4 },
  itemsHeaderCellRight: { textAlign: 'right' },
  textBlock: { gap: 4, marginTop: 6 },

  dispatchSection: { gap: 10 },
  unavailableBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  unavailableText: { flex: 1, color: colors.text, fontSize: 13 },
  dispatchGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  dispatchTile: {
    flexBasis: '47%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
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
  dispatchTileDisabled: { opacity: 0.6 },
  dispatchIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  dispatchLabel: { fontSize: 13, fontWeight: '700', color: colors.text },
  dispatchCaption: { fontSize: 11, color: colors.textMuted, marginTop: 1 },

  footer: {
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footerShareWrap: { flex: 1 },
  footerPrimaryWrap: { flex: 1.4 },
}));

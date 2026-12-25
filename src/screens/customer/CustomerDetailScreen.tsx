import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { SlidingHighlight } from '@/components/shared/SlidingHighlight';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { guardBusinessWrite } from '@/components/account/guardBusinessWrite';
import { ActionButton } from '@/components/businessCard/ActionButton';
import { CustomerActivityRow } from '@/components/customer/CustomerActivityRow';
import { avatarStyleFor, initialsFor } from '@/components/customer/CustomerListRow';
import { useContextualMenu } from '@/components/shared/ContextualMenu';
import { useInvoiceLimitGuard } from '@/components/subscription/useInvoiceLimitGuard';
import { InvoiceStatusBadge, useStatusColors } from '@/components/invoice/InvoiceStatusBadge';
import { PAYMENT_TERMS_OPTIONS } from '@/domain/business/types';
import { CustomerHasBillingHistoryError, customerHasBillingHistoryMessage } from '@/domain/customer/errors';
import type { Customer } from '@/domain/customer/types';
import { addDaysIso, todayIsoDate } from '@/domain/invoice/formMapping';
import type { InvoiceStatus } from '@/domain/invoice/types';
import { formatDisplayDate } from '@/domain/shared/dateDisplay';
import { openEmail, openGoogleMaps, openPhone, openWebsite, openWhatsApp } from '@/lib/linking';
import type { RootStackParamList } from '@/navigation/types';
import { useCustomerActivityStore } from '@/state/customerActivityStore';
import { useCustomerStore } from '@/state/customerStore';
import { otherCurrencyNote } from '@/domain/shared/currencyScope';
import { useCurrencyCode, useFormatMoney, useInvoiceFormatMoney } from '@/state/currencyContext';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { useInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { useInvoiceStore, type InvoiceWithStatus } from '@/state/invoiceStore';
import { useInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { toast } from '@/state/toastStore';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'CustomerDetail'>;

type LoadStatus = 'loading' | 'ready' | 'error' | 'not-found';
type DetailTab = 'invoices' | 'payments';

const STATUS_ICON: Record<InvoiceStatus, keyof typeof Feather.glyphMap> = {
  unpaid: 'file-text',
  partial: 'clock',
  paid: 'check-circle',
  overdue: 'alert-circle',
  cancelled: 'x-circle',
  free: 'gift',
};

/**
 * Customer Detail, restyled to match the Stitch "Customer Detail" design: a
 * profile header card, a real outstanding-balance hero metric with an
 * unpaid/collected progress split, Total Invoiced / Paid to Date tiles,
 * Create Invoice / Record Payment CTAs, a row of contact quick-actions, and
 * segmented Invoices/Payments tabs over the customer's real ledger.
 *
 * Every number here is derived from `CustomerBalanceSummary` (via
 * `customerActivityStore`) and the customer's real invoices/payments — never
 * fabricated.
 */
export function CustomerDetailScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { customerId } = route.params;
  const { getById, remove } = useCustomerStore();
  const { summary, history, load: loadActivity } = useCustomerActivityStore();
  const { listForCustomer } = useInvoiceStore();
  const { selection: invoiceTypeSelection, load: loadInvoiceType } = useInvoiceTypeStore();
  const { settings: invoiceSettings, load: loadInvoiceSettings } = useInvoiceSettingsStore();
  const { guard: guardInvoiceCreation, modal: invoiceLimitModal } = useInvoiceLimitGuard(navigation);
  const formatMoney = useFormatMoney();
  const currency = useCurrencyCode();
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [invoices, setInvoices] = useState<InvoiceWithStatus[]>([]);
  const [activeTab, setActiveTab] = useState<DetailTab>('invoices');

  useEffect(() => {
    loadInvoiceType();
    loadInvoiceSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      try {
        const found = await getById(customerId);
        if (cancelled) {
          return;
        }
        if (!found) {
          setStatus('not-found');
          return;
        }
        setCustomer(found);
        const [, customerInvoices] = await Promise.all([
          loadActivity(customerId, currency),
          listForCustomer(customerId),
        ]);
        if (cancelled) {
          return;
        }
        setInvoices(customerInvoices);
        setStatus('ready');
      } catch {
        if (!cancelled) {
          setStatus('error');
        }
      }
    };
    loadAll();
    // M-03: reload whenever the screen comes back into focus (e.g. after Edit Customer, Record Payment or an
    // invoice change), so it never shows the old phone/email or balances after a save elsewhere.
    const unsubscribe = navigation.addListener?.('focus', () => {
      loadAll();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId, currency, navigation]);

  // Same flow as the Customer List's delete: confirm, remove, toast. On success there is nothing left to show, so go back.
  const handleDeleteCustomer = (target: Customer) => {
    if (!guardBusinessWrite()) {
      return;
    }
    Alert.alert('Delete customer', `Delete "${target.name}"? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await remove(target.id);
            toast.success(`Customer "${target.name}" deleted`);
            navigation.goBack();
          } catch (error) {
            if (error instanceof CustomerHasBillingHistoryError) {
              // Can never succeed, so explain why rather than suggesting a retry (BUG-07).
              toast.error({ title: "Can't delete this customer", message: customerHasBillingHistoryMessage(target.name) });
              return;
            }
            toast.error({ title: "Couldn't delete", message: 'This customer could not be deleted. Please try again.' });
          }
        },
      },
    ]);
  };

  // Secondary actions live in the header's ☰ menu; Create Invoice / Record Payment stay on the screen.
  useContextualMenu(
    navigation,
    status === 'ready' && customer
      ? [
          {
            key: 'edit',
            label: 'Edit Customer',
            icon: 'edit-2',
            onPress: () => navigation.navigate('EditCustomer', { customerId }),
            testID: 'action-edit-customer',
          },
          {
            key: 'delete',
            label: 'Delete Customer',
            icon: 'trash-2',
            onPress: () => handleDeleteCustomer(customer),
            destructive: true,
            testID: 'action-delete-customer',
          },
        ]
      : [],
  );

  if (status === 'loading') {
    return (
      <View style={styles.centered} testID="customer-detail-loading">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'not-found') {
    return (
      <View style={styles.centered} testID="customer-detail-not-found">
        <Text style={styles.errorText}>This customer no longer exists.</Text>
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  if (status === 'error' || !customer) {
    return (
      <View style={styles.centered} testID="customer-detail-error">
        <Text style={styles.errorText}>Couldn't load this customer.</Text>
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  const avatarStyle = avatarStyleFor(customer.id, colors);
  const overdueCount = invoices.filter((entry) => entry.status === 'overdue').length;
  const paidCount = invoices.filter((entry) => entry.status === 'paid').length;
  const paymentEntries = history.filter((entry) => entry.type === 'payment');

  const totalBilled = summary.totalBilled;
  const pctUnpaid = totalBilled > 0 ? Math.min(100, (summary.outstanding / totalBilled) * 100) : 0;
  const pctCollected = totalBilled > 0 ? Math.max(0, 100 - pctUnpaid) : 0;

  const handleCreateInvoice = () => {
    // Early feedback only: at the monthly limit, go straight to Pricing. The real limit is enforced when the invoice is saved.
    guardInvoiceCreation(startCreateInvoice);
  };

  const startCreateInvoice = () => {
    const invoiceTypeId = invoiceTypeSelection?.invoiceTypeId ?? 'general';
    const termsDays = invoiceSettings?.defaultPaymentTermsDays ?? null;
    const terms =
      termsDays != null ? (PAYMENT_TERMS_OPTIONS.find((o) => o.value === termsDays)?.label ?? null) : null;
    const dueDate = termsDays != null ? addDaysIso(todayIsoDate(), termsDays) : null;

    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId, terms, dueDate });
    useInvoiceDraftStore.getState().setCustomer(customer);
    navigation.navigate('CreateInvoiceItems');
  };

  const handleRecordPayment = () =>
    navigation.navigate('InvoiceList', {
      customerId,
      onSelectInvoice: (invoice) => navigation.navigate('RecordPayment', { invoiceId: invoice.id }),
    });

  return (
    <>
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      testID="customer-detail-screen"
    >
      {/* Customer Profile Header Card */}
      <View style={styles.card} testID="customer-detail-info">
        <View style={styles.profileRow}>
          <View style={[styles.avatar, { backgroundColor: avatarStyle.background }]}>
            <Text style={[styles.avatarText, { color: avatarStyle.foreground }]}>
              {initialsFor(customer.name)}
            </Text>
          </View>
          <View style={styles.profileInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.name}>
                {customer.name}
              </Text>
            </View>
            {!!(customer.address || customer.email) && (
              <Text style={styles.profileSubtitle}>
                {[customer.address, customer.email].filter(Boolean).join(' • ')}
              </Text>
            )}
            {!!customer.phone && (
              <View style={styles.chipsRow}>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Call customer"
                  testID="action-call"
                  onPress={() => openPhone(customer.phone!)}
                  style={styles.contactChip}
                >
                  <Feather name="phone" size={12} color={colors.primary} />
                  <Text style={styles.contactChipText}>{customer.phone}</Text>
                </PressableScale>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Prominent Financial Stat Cards — all real, from CustomerBalanceSummary */}
      <View style={styles.card}>
        <View style={styles.balanceHeader}>
          <View>
            <Text style={styles.statLabel}>Outstanding Balance</Text>
            <Text
              style={[styles.balanceValue, summary.outstanding > 0 && styles.balanceValueDanger]}
              testID="summary-outstanding"
            >
              {formatMoney(summary.outstanding)}
            </Text>
          </View>
          {overdueCount > 0 && (
            <View style={styles.overdueBadge} testID="customer-detail-overdue-badge">
              <Feather name="alert-triangle" size={13} color={colors.danger} />
              <Text style={styles.overdueBadgeText}>
                {overdueCount} Overdue Invoice{overdueCount === 1 ? '' : 's'}
              </Text>
            </View>
          )}
        </View>
        {totalBilled > 0 ? (
          <>
            <View style={styles.progressTrack}>
              <View style={[styles.progressUnpaid, { width: `${pctUnpaid}%` }]} />
              <View style={[styles.progressCollected, { width: `${pctCollected}%` }]} />
            </View>
            <View style={styles.progressCaptionRow}>
              <Text style={styles.progressCaption}>{pctUnpaid.toFixed(1)}% unpaid ratio</Text>
              <Text style={styles.progressCaptionCollected}>{pctCollected.toFixed(1)}% collected</Text>
            </View>
          </>
        ) : (
          <Text style={styles.progressCaption}>Nothing billed to this customer yet.</Text>
        )}
        {summary.otherCurrencyCount > 0 && (
          <Text style={styles.progressCaption} testID="customer-detail-other-currency-note">
            {otherCurrencyNote(summary.otherCurrencyCount, currency)}
          </Text>
        )}
      </View>

      <View style={styles.statGridRow}>
        <View style={[styles.card, styles.statTile]}>
          <View style={styles.statTileHeader}>
            <Text style={styles.statLabel}>Total Invoiced</Text>
            <Feather name="file-text" size={16} color={colors.primary} />
          </View>
          <Text style={styles.statTileValue} testID="summary-billed">
            {formatMoney(summary.totalBilled)}
          </Text>
          <Text style={styles.statTileCaption} testID="summary-invoice-count">
            {summary.invoiceCount} Invoice{summary.invoiceCount === 1 ? '' : 's'} Issued
          </Text>
        </View>
        <View style={[styles.card, styles.statTile]}>
          <View style={styles.statTileHeader}>
            <Text style={styles.statLabel}>Paid to Date</Text>
            <Feather name="check-circle" size={16} color={colors.success} />
          </View>
          <Text style={[styles.statTileValue, styles.statTileValueGreen]} testID="summary-paid">
            {formatMoney(summary.totalPaid)}
          </Text>
          <Text style={styles.statTileCaption}>
            {paidCount} Settled in Full
          </Text>
        </View>
      </View>

      {/* Quick Action Buttons Row */}
      <View style={styles.ctaRow}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Create invoice"
          testID="action-create-invoice"
          onPress={handleCreateInvoice}
          style={({ pressed }) => [styles.ctaPrimary, pressed && styles.pressed]}
        >
          <Feather name="plus" size={18} color={colors.primaryText} />
          <Text style={styles.ctaPrimaryText}>Create Invoice</Text>
        </PressableScale>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Record payment"
          testID="action-record-payment"
          onPress={handleRecordPayment}
          style={({ pressed }) => [styles.ctaSecondary, pressed && styles.pressed]}
        >
          <Feather name="credit-card" size={18} color={colors.success} />
          <Text style={styles.ctaSecondaryText}>Record Payment</Text>
        </PressableScale>
      </View>

      {/* Contact quick-actions — Stitch shows a single "mail" icon button here; the rest appear when the matching field is set (same behavior this screen already had). */}
      <View style={styles.iconRow}>
        {!!customer.email && (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Email customer"
            testID="action-email"
            onPress={() => openEmail(customer.email!)}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Feather name="mail" size={18} color={colors.textMuted} />
          </PressableScale>
        )}
        {!!customer.phone && (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="WhatsApp customer"
            testID="action-whatsapp"
            onPress={() => openWhatsApp(customer.phone!)}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Feather name="message-circle" size={18} color={colors.textMuted} />
          </PressableScale>
        )}
        {!!customer.website && (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Open website"
            testID="action-website"
            onPress={() => openWebsite(customer.website!)}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Feather name="globe" size={18} color={colors.textMuted} />
          </PressableScale>
        )}
        {!!customer.address && (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Get directions"
            testID="action-directions"
            onPress={() => openGoogleMaps({ address: customer.address })}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Feather name="map-pin" size={18} color={colors.textMuted} />
          </PressableScale>
        )}
      </View>

      {/* Interactive Segmented Tabs */}
      <View style={styles.tabsWrap}>
        <SlidingHighlight index={activeTab === 'invoices' ? 0 : 1} count={2} inset={4} gap={4} style={styles.tabHighlight} />
        <Pressable
          testID="customer-detail-tab-invoices"
          onPress={() => setActiveTab('invoices')}
          style={styles.tab}
        >
          <Text style={[styles.tabText, activeTab === 'invoices' && styles.tabTextActive]}>Invoices</Text>
          <View style={styles.tabCount}>
            <Text style={styles.tabCountText}>{invoices.length}</Text>
          </View>
        </Pressable>
        <Pressable
          testID="customer-detail-tab-payments"
          onPress={() => setActiveTab('payments')}
          style={styles.tab}
        >
          <Text style={[styles.tabText, activeTab === 'payments' && styles.tabTextActive]}>Payments</Text>
          <View style={styles.tabCount}>
            <Text style={styles.tabCountText}>{paymentEntries.length}</Text>
          </View>
        </Pressable>
      </View>

      {/* Customer's Ledger Items */}
      <View style={styles.listSection}>
        <View style={styles.listHeaderRow}>
          <Text style={styles.listHeaderLabel}>Recent Transactions</Text>
        </View>

        {activeTab === 'invoices' && (
          <View style={styles.invoicesList} testID="customer-detail-invoices">
            {invoices.length === 0 ? (
              <Text style={styles.emptyText}>No invoices yet.</Text>
            ) : (
              invoices.map((entry) => (
                <InvoiceLedgerRow
                  key={entry.invoice.id}
                  entry={entry}
                  onPress={() => navigation.navigate('InvoiceDetail', { invoiceId: entry.invoice.id })}
                  testID={`customer-invoice-row-${entry.invoice.id}`}
                />
              ))
            )}
          </View>
        )}

        {activeTab === 'payments' && (
          <View style={styles.invoicesList} testID="customer-detail-payments">
            {paymentEntries.length === 0 ? (
              <Text style={styles.emptyText}>No payments yet.</Text>
            ) : (
              paymentEntries.map((entry) => (
                <CustomerActivityRow
                  key={entry.id}
                  entry={entry}
                  testID={`customer-payment-row-${entry.id}`}
                />
              ))
            )}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="View full history"
          testID="action-view-history"
          onPress={() => navigation.navigate('CustomerHistory', { customerId })}
          style={({ pressed }) => [styles.historyLink, pressed && styles.pressed]}
        >
          <Text style={styles.historyLinkText}>View full history</Text>
          <Feather name="chevron-right" size={14} color={colors.primary} />
        </Pressable>
      </View>
    </ScrollView>
    {invoiceLimitModal}
    </>
  );
}

function InvoiceLedgerRow({
  entry,
  onPress,
  testID,
}: {
  entry: InvoiceWithStatus;
  onPress: () => void;
  testID?: string;
}) {
  const { STATUS_BACKGROUND, STATUS_TEXT } = useStatusColors();
  const styles = useStyles();
  const { invoice, status, totals } = entry;
  const formatMoney = useInvoiceFormatMoney(invoice.currency);

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`Open invoice ${invoice.invoiceNumber}`}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.ledgerRow, pressed && styles.pressed]}
    >
      <View style={styles.ledgerRowLeft}>
        <View style={[styles.ledgerIcon, { backgroundColor: STATUS_BACKGROUND[status] }]}>
          <Feather name={STATUS_ICON[status]} size={18} color={STATUS_TEXT[status]} />
        </View>
        <View style={styles.ledgerInfo}>
          <View style={styles.ledgerTitleRow}>
            <Text style={styles.ledgerNumber} numberOfLines={1}>
              {invoice.invoiceNumber}
            </Text>
            <InvoiceStatusBadge status={status} />
          </View>
          <Text style={[styles.ledgerCaption, status === 'overdue' && styles.ledgerCaptionDanger]}>
            {invoiceCaption(entry)}
          </Text>
        </View>
      </View>
      <View style={styles.ledgerTrailing}>
        <Text style={[styles.ledgerAmount, status === 'overdue' && styles.ledgerCaptionDanger]}>
          {formatMoney(totals.grandTotal)}
        </Text>
        <Text style={styles.ledgerSecondaryCaption} numberOfLines={1}>
          {itemSummary(entry)}
        </Text>
      </View>
    </PressableScale>
  );
}

function invoiceCaption(entry: InvoiceWithStatus): string {
  const { invoice, status } = entry;
  if (status === 'overdue') {
    return `Overdue • due ${formatIsoDate(invoice.dueDate)}`;
  }
  if (status === 'paid' || status === 'free') {
    return `Issued ${formatIsoDate(invoice.issueDate)}`;
  }
  return invoice.dueDate ? `Due ${formatIsoDate(invoice.dueDate)}` : `Issued ${formatIsoDate(invoice.issueDate)}`;
}

function itemSummary(entry: InvoiceWithStatus): string {
  const { items } = entry.invoice;
  if (items.length === 0) {
    return '';
  }
  if (items.length === 1) {
    return items[0].itemName;
  }
  return `${items.length} items`;
}

function formatIsoDate(isoDate: string | null): string {
  if (!isoDate) {
    return '—';
  }
  return formatDisplayDate(isoDate);
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { color: colors.danger, fontWeight: '600' },
  pressed: { opacity: 0.75 },

  card: {
    ...surfaces.card(colors),
    padding: 16,
  },

  profileRow: { flexDirection: 'row', gap: 12 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  avatarText: { fontSize: 20, fontWeight: '700' },
  profileInfo: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontSize: 17, fontWeight: '700', color: colors.text, flexShrink: 1 },
  profileSubtitle: { fontSize: 13, color: colors.textMuted, flexShrink: 1 },
  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 4 },
  contactChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: colors.background,
  },
  contactChipText: { fontSize: 11, fontWeight: '600', color: colors.textMuted },

  balanceHeader: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  balanceValue: { fontSize: 28, fontWeight: '700', color: colors.text, marginTop: 4, letterSpacing: -0.5 },
  balanceValueDanger: { color: colors.danger },
  overdueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.dangerBg,
  },
  overdueBadgeText: { fontSize: 11, fontWeight: '700', color: colors.danger },
  progressTrack: {
    flexDirection: 'row',
    marginTop: 12,
    width: '100%',
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  progressUnpaid: { backgroundColor: colors.danger, height: '100%' },
  progressCollected: { backgroundColor: colors.success, height: '100%' },
  progressCaptionRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  progressCaption: { fontSize: 11, color: colors.textMuted },
  progressCaptionCollected: { fontSize: 11, color: colors.success, fontWeight: '600' },

  statGridRow: { flexDirection: 'row', gap: 12 },
  statTile: { flex: 1, gap: 4 },
  statTileHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statTileValue: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 4 },
  statTileValueGreen: { color: colors.success },
  statTileCaption: { fontSize: 11, color: colors.textMuted, marginTop: 2 },

  ctaRow: { flexDirection: 'row', gap: 10 },
  ctaPrimary: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaPrimaryText: { color: colors.primaryText, fontWeight: '700', fontSize: 14 },
  ctaSecondary: {
    ...surfaces.flat(colors),
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaSecondaryText: { color: colors.text, fontWeight: '700', fontSize: 14 },

  iconRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  iconButton: {
    ...surfaces.flat(colors),
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },

  tabsWrap: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 14, backgroundColor: colors.background },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  tabHighlight: { ...surfaces.raised(colors), backgroundColor: colors.surface, borderRadius: 10 },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  tabTextActive: { color: colors.primary },
  tabCount: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, backgroundColor: colors.background },
  tabCountText: { fontSize: 10, fontWeight: '700', color: colors.textMuted },

  listSection: { gap: 10 },
  listHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  listHeaderLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  invoicesList: { gap: 10 },
  emptyText: { fontSize: 13, color: colors.textMuted },

  ledgerRow: {
    ...surfaces.row(colors),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 12,
  },
  ledgerRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  ledgerIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  ledgerInfo: { flex: 1, minWidth: 0, gap: 3 },
  ledgerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  ledgerNumber: { fontSize: 14, fontWeight: '700', color: colors.text },
  ledgerCaption: { fontSize: 11, color: colors.textMuted },
  ledgerCaptionDanger: { color: colors.danger },
  ledgerTrailing: { alignItems: 'flex-end', gap: 2, flexShrink: 0 },
  ledgerAmount: { fontSize: 15, fontWeight: '700', color: colors.text },
  ledgerSecondaryCaption: { fontSize: 11, color: colors.textMuted, maxWidth: 120 },

  historyLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10 },
  historyLinkText: { fontSize: 13, fontWeight: '700', color: colors.primary },
}));

import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, View } from 'react-native';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text, TextInput } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { InvoiceListRow } from '@/components/invoice/InvoiceListRow';
import { StickyUnderPanel, useCollapsingListHeader } from '@/components/shared/CollapsingListHeader';
import { DateSectionFooter, DateSectionHeader } from '@/components/shared/DateSectionHeader';
import { EmptyStateCard } from '@/components/shared/EmptyStateCard';
import { FilterChip, FilterChipRow } from '@/components/shared/FilterChips';
import { FAB_LIST_BOTTOM_PADDING, FloatingActionButton } from '@/components/shared/FloatingActionButton';
import { SteadyHeightView } from '@/components/shared/SteadyHeightView';
import { PAYMENT_TERMS_OPTIONS } from '@/domain/business/types';
import { addDaysIso, todayIsoDate } from '@/domain/invoice/formMapping';
import { INVOICE_STATUS_LABELS } from '@/domain/invoice/status';
import type { InvoiceStatus } from '@/domain/invoice/types';
import { groupByDateSection } from '@/domain/shared/dateSections';
import type { RootStackParamList } from '@/navigation/types';
import { isInCurrencyScope, otherCurrencyNote } from '@/domain/shared/currencyScope';
import { useCurrencyCode, useFormatMoney } from '@/state/currencyContext';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { useInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { useInvoiceStore, type InvoiceWithStatus } from '@/state/invoiceStore';
import { useInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { useInvoiceLimitGuard } from '@/components/subscription/useInvoiceLimitGuard';
import { surfaces } from '@/theme/surfaces';
import { makeStyles, useTheme } from '@/theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'InvoiceList'>;

type StatusFilter = InvoiceStatus | 'all';
type SortMode = 'newest' | 'oldest';

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unpaid', label: INVOICE_STATUS_LABELS.unpaid },
  { value: 'overdue', label: INVOICE_STATUS_LABELS.overdue },
  { value: 'partial', label: INVOICE_STATUS_LABELS.partial },
  { value: 'paid', label: INVOICE_STATUS_LABELS.paid },
  { value: 'cancelled', label: INVOICE_STATUS_LABELS.cancelled },
];

/**
 * Invoice List, restyled to match the Stitch "Invoice List" design: a pill
 * search bar with a sort toggle, All/Unpaid/Overdue/Partial/Paid status pills
 * (each with a real count), a real "Total Outstanding" summary card, Stitch-
 * style invoice cards grouped into date sections, and a floating "Create
 * Invoice" button.
 *
 * Unlike the previous version, the status pills and sort are client-side
 * derivations over the already-loaded `entries` (same pattern as the
 * restyled Item/Customer List's category/status chips) instead of round-
 * tripping through `invoiceStore`'s own `filter.status` — that way every
 * pill can show its own real count at once, not just whichever status is
 * currently selected. Search still hits the store for real (`setFilter`),
 * same as before.
 *
 * "Total Outstanding" and its "N pending or overdue invoices" caption are
 * computed from each entry's own `totals`/`status`/`amountPaid`.
 *
 * "Create Invoice – Customer" (the brief's screen #2) isn't a separate
 * screen here — starting a new invoice seeds `invoiceDraftStore` and opens
 * `CustomerList` in picker mode (built for exactly this in Phase 5), then
 * forwards into `CreateInvoiceItems` once a customer is chosen.
 *
 * Doubles as an invoice **picker** (Phase 7) when `route.params.onSelectInvoice`
 * is provided — Customer Detail's "Record payment" action needs the
 * customer's own invoice picked first, and reuses this screen instead of a
 * second, near-duplicate list, mirroring `ItemListScreen`/`CustomerListScreen`'s
 * picker mode. `route.params.customerId`, when set, scopes the list to that
 * customer for as long as this screen instance is mounted — applied on mount
 * and cleared again on unmount, so it never leaks into the global filter the
 * plain "Invoices" tab shares. The status pills, sort toggle, summary card
 * and bottom nav are only shown in plain mode, not while picking.
 */
export function InvoiceListScreen({ navigation, route }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const onSelectInvoice = route.params?.onSelectInvoice;
  const scopedCustomerId = route.params?.customerId;
  const { status, entries, filter, error, load, setFilter } = useInvoiceStore();
  const { selection: invoiceTypeSelection, load: loadInvoiceType } = useInvoiceTypeStore();
  const { settings: invoiceSettings, load: loadInvoiceSettings } = useInvoiceSettingsStore();
  const { guard: guardInvoiceCreation, modal: invoiceLimitModal } = useInvoiceLimitGuard(navigation);
  const formatMoney = useFormatMoney();
  const currency = useCurrencyCode();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');

  useEffect(() => {
    if (scopedCustomerId) {
      setFilter({ customerId: scopedCustomerId });
    } else {
      load();
    }
    loadInvoiceType();
    loadInvoiceSettings();
    return () => {
      if (scopedCustomerId) {
        setFilter({ customerId: undefined });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedCustomerId]);

  const statusCounts = useMemo(() => {
    const counts: Partial<Record<InvoiceStatus, number>> = {};
    for (const entry of entries) {
      counts[entry.status] = (counts[entry.status] ?? 0) + 1;
    }
    return counts;
  }, [entries]);

  // Cancelled invoices are kept in the list but owe nothing. The total is in the business currency only (C-01):
  // invoices in other currencies are never added in, just counted for the note under the card.
  const openEntries = useMemo(
    () => entries.filter((entry) => entry.status !== 'paid' && entry.status !== 'cancelled' && entry.status !== 'free'),
    [entries],
  );
  const outstandingEntries = useMemo(
    () => openEntries.filter((entry) => isInCurrencyScope(entry.invoice.currency, currency)),
    [openEntries, currency],
  );
  const otherCurrencyCount = openEntries.length - outstandingEntries.length;
  const totalOutstanding = useMemo(
    () => outstandingEntries.reduce((sum, entry) => sum + Math.max(0, entry.totals.grandTotal - entry.amountPaid), 0),
    [outstandingEntries],
  );

  const visibleEntries = useMemo(() => {
    // Picking an invoice is always for recording a payment, and a Free invoice takes none (M-12).
    const pickable = onSelectInvoice ? entries.filter((entry) => entry.status !== 'free') : entries;
    const list = statusFilter === 'all' ? pickable : pickable.filter((entry) => entry.status === statusFilter);
    return sortMode === 'newest' ? list : [...list].reverse();
  }, [entries, statusFilter, sortMode, onSelectInvoice]);

  // Invoices are already sorted newest-issue-date first (`sortInvoices`), so
  // consecutive same-day entries collapse into one "Today"/"Yesterday"/date
  // section — the WhatsApp-style separator, per `DateSectionHeader`.
  const sections = useMemo(
    () => groupByDateSection(visibleEntries, (entry) => entry.invoice.issueDate),
    [visibleEntries],
  );

  // `entries` is already search-filtered by the store, so an empty result
  // only means "no invoices exist" while no search text is applied.
  const hasNoInvoices = status === 'ready' && entries.length === 0 && !filter.searchText;
  const hasNoMatches = status === 'ready' && !hasNoInvoices && visibleEntries.length === 0;

  const showControlBar = !hasNoInvoices;
  const showList = status === 'ready' && visibleEntries.length > 0;
  // The panel overlays the list so it can slide away while scrolling; everything else is pushed below it.
  const collapsing = useCollapsingListHeader(showList);
  const panelOffset = showControlBar ? collapsing.panelHeight : 0;

  const clearSearchAndFilters = () => {
    setStatusFilter('all');
    setFilter({ searchText: '' });
  };

  const handleOpenInvoice = (entry: InvoiceWithStatus) => {
    if (onSelectInvoice) {
      // Pop this picker off the stack *before* invoking the callback: the
      // callback (e.g. "Record payment") typically pushes the next screen
      // itself, and calling goBack() after that would pop that freshly-
      // pushed screen right back off instead of this one.
      navigation.goBack();
      onSelectInvoice(entry.invoice);
      return;
    }
    navigation.navigate('InvoiceDetail', { invoiceId: entry.invoice.id });
  };

  const handleCreate = () => {
    // Early feedback only: at the monthly limit, show the InvoiceLimitModal. The real limit is enforced when the invoice is saved.
    guardInvoiceCreation(startCreateInvoice);
  };

  const startCreateInvoice = () => {
    const invoiceTypeId = invoiceTypeSelection?.invoiceTypeId ?? 'general';
    const termsDays = invoiceSettings?.defaultPaymentTermsDays ?? null;
    const terms = termsDays != null ? (PAYMENT_TERMS_OPTIONS.find((o) => o.value === termsDays)?.label ?? null) : null;
    const dueDate = termsDays != null ? addDaysIso(todayIsoDate(), termsDays) : null;

    useInvoiceDraftStore.getState().startCreate({ invoiceTypeId, terms, dueDate });
    navigation.navigate('CustomerList', {
      onSelectCustomer: (customer) => {
        useInvoiceDraftStore.getState().setCustomer(customer);
        navigation.navigate('CreateInvoiceItems');
      },
    });
  };

  return (
    <View style={styles.screen} testID="invoice-list-screen">
      {/* Search, sort and filters are pointless with nothing to search, so the empty state stands alone.
          The panel scrolls away with the list and returns when the list is back at its top. */}
      {showControlBar && (
        <Animated.View
          ref={collapsing.panelProps.ref}
          onLayout={collapsing.panelProps.onLayout}
          style={[styles.controlBar, collapsing.panelProps.style]}
        >
          <View style={styles.searchRow}>
            <View style={styles.searchPill}>
              <Feather name="search" size={18} color={colors.textMuted} />
              <TextInput
                value={filter.searchText}
                onChangeText={(text) => setFilter({ searchText: text })}
                placeholder="Search invoices"
                placeholderTextColor={colors.placeholderText}
                style={styles.searchInput}
                accessibilityLabel="Search invoices"
                accessibilityRole="search"
                testID="invoice-search"
              />
            </View>
            {!onSelectInvoice && (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Toggle sort order"
                testID="invoice-sort-toggle"
                onPress={() => setSortMode((m) => (m === 'newest' ? 'oldest' : 'newest'))}
                style={styles.sortButton}
              >
                <Feather name="repeat" size={16} color={colors.primary} />
                <Text style={styles.sortButtonText}>{sortMode === 'newest' ? 'Newest' : 'Oldest'}</Text>
              </PressableScale>
            )}
          </View>

          {!onSelectInvoice && (
            <FilterChipRow testID="invoice-status-filter">
              {STATUS_FILTERS.map((option) => (
                <FilterChip
                  key={option.value}
                  label={option.label}
                  count={option.value === 'all' ? entries.length : statusCounts[option.value] ?? 0}
                  active={statusFilter === option.value}
                  onPress={() => setStatusFilter(option.value)}
                  testID={`invoice-status-filter-${option.value}`}
                />
              ))}
            </FilterChipRow>
          )}

          {!onSelectInvoice && status === 'ready' && entries.length > 0 && (
            <View style={styles.summaryCard}>
              <View style={styles.summaryLeft}>
                <View style={styles.summaryEyebrow}>
                  <View style={styles.summaryDot} />
                  <Text style={styles.summaryEyebrowText}>Total Outstanding</Text>
                </View>
                <Text style={styles.summaryValue}>{formatMoney(totalOutstanding)}</Text>
                <Text style={styles.summaryCaption}>
                  {outstandingEntries.length} pending or overdue invoice{outstandingEntries.length === 1 ? '' : 's'}
                </Text>
                {otherCurrencyCount > 0 && (
                  <Text style={styles.summaryCaption} testID="invoice-list-other-currency-note">
                    {otherCurrencyNote(otherCurrencyCount, currency)}
                  </Text>
                )}
              </View>
            </View>
          )}
        </Animated.View>
      )}

      {/* Wraps everything between the top of the screen and the bottom nav, so the floating button sits just above the nav. */}
      <SteadyHeightView>
        {(status === 'loading' || status === 'idle') && (
          <View style={[styles.centered, { paddingTop: panelOffset }]} testID="invoice-list-loading">
            <ActivityIndicator color={colors.primary} />
          </View>
        )}

        {status === 'error' && (
          <View style={[styles.centered, { paddingTop: panelOffset }]} testID="invoice-list-error">
            <Text style={styles.errorText}>Couldn't load invoices.</Text>
            <Text style={styles.errorDetail}>{error}</Text>
            <ActionButton label="Try again" onPress={load} />
          </View>
        )}

        {hasNoInvoices && (
          <EmptyStateCard
            testID="invoice-list-empty"
            icon="file-text"
            title="No invoices yet"
            message={
              onSelectInvoice
                ? 'There are no invoices to choose from yet.'
                : 'Create your first invoice to start sending invoices and managing payments.'
            }
            actionLabel={onSelectInvoice ? undefined : 'Create invoice'}
            actionIcon="plus"
            onAction={handleCreate}
            actionTestID="action-create-invoice"
            secondaryActionLabel={onSelectInvoice ? undefined : 'See example invoices'}
            onSecondaryAction={() => navigation.navigate('ExampleInvoices')}
            secondaryActionTestID="action-see-examples"
          />
        )}

        {hasNoMatches && (
          <View style={[styles.body, { paddingTop: panelOffset }]}>
            <EmptyStateCard
              testID="invoice-list-no-filter-matches"
              icon="search"
              title="No matching invoices"
              message={
                statusFilter !== 'all'
                  ? 'No invoices match your current search and filters.'
                  : 'No invoices match your search. Try a different name or number.'
              }
              actionLabel={statusFilter !== 'all' ? 'Clear filters' : 'Clear search'}
              actionVariant="secondary"
              onAction={clearSearchAndFilters}
              actionTestID="invoice-list-clear-filters"
            />
          </View>
        )}

        {showList && (
          // Date pills stick just under whatever part of the panel is still on screen.
          <StickyUnderPanel value={collapsing.visiblePanelHeight}>
            <Animated.SectionList
              testID="invoice-list"
              sections={sections}
              keyExtractor={(entry) => entry.invoice.id}
              {...collapsing.listProps}
              contentContainerStyle={[styles.listContent, { paddingTop: panelOffset }]}
              ItemSeparatorComponent={() => <View style={styles.separator} />}
              renderSectionHeader={({ section }) => <DateSectionHeader label={section.title} />}
              renderSectionFooter={() => <DateSectionFooter />}
              renderItem={({ item: entry }) => (
                <InvoiceListRow
                  entry={entry}
                  onPress={() => handleOpenInvoice(entry)}
                  testID={`invoice-row-${entry.invoice.id}`}
                />
              )}
            />
          </StickyUnderPanel>
        )}

        {/* With no invoices yet, the button lives inside the empty-state card instead. */}
        {!onSelectInvoice && status === 'ready' && !hasNoInvoices && (
          <FloatingActionButton
            label="Create invoice"
            icon="plus"
            accessibilityLabel="Create new invoice"
            onPress={handleCreate}
            testID="action-create-invoice"
          />
        )}
      </SteadyHeightView>
      {invoiceLimitModal}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Clips the panel as it slides up, so it never covers the page header above this screen.
  screen: { flex: 1, backgroundColor: colors.background, overflow: 'hidden' },
  // Absolutely positioned over the list so it can slide out of view while scrolling (`useCollapsingListHeader`).
  controlBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    padding: 16,
    paddingBottom: 10,
    gap: 10,
    backgroundColor: colors.background,
  },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchPill: {
    ...surfaces.flat(colors),
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.text, padding: 0 },
  sortButton: {
    ...surfaces.flat(colors),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: colors.surface,
  },
  sortButtonText: { fontSize: 12, fontWeight: '700', color: colors.text },

  summaryCard: {
    ...surfaces.card(colors),
    padding: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  summaryLeft: { flex: 1, gap: 2 },
  summaryEyebrow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.danger,
  },
  summaryEyebrowText: { fontSize: 11, color: colors.textMuted },
  summaryValue: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },
  summaryCaption: { fontSize: 11, color: colors.textMuted },

  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  errorText: { color: colors.danger, fontWeight: '600' },
  errorDetail: { color: colors.textMuted, fontSize: 12, textAlign: 'center' },
  body: { flex: 1 },
  // Extra bottom padding keeps the last card scrollable out from under the floating button.
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: FAB_LIST_BOTTOM_PADDING,
  },
  separator: { height: 8 },
}));

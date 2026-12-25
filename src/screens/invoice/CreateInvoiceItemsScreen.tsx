import { Feather } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React, { useEffect } from 'react';
import { Alert, View } from 'react-native';
import { AnimatedRows } from '@/components/shared/AnimatedRows';
import { PressableScale } from '@/components/shared/PressableScale';
import { Text } from '@/components/shared/ScaledText';

import { ActionButton } from '@/components/businessCard/ActionButton';
import { DropdownPicker } from '@/components/business/DropdownPicker';
import { InvoiceLineRow } from '@/components/invoice/InvoiceLineRow';
import { InvoiceTotalsSummary } from '@/components/invoice/InvoiceTotalsSummary';
import { BottomActionBar } from '@/components/shared/BottomActionBar';
import { KeyboardAvoidingScreen } from '@/components/shared/KeyboardAvoidingScreen';
import { calculateInvoiceTotals, calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
import {
  canSafelyConvertPricingMethod,
  invoiceLineFromItem,
  reconcileInvoiceLineWithFieldConfig,
} from '@/domain/invoice/snapshot';
import { describeLineMeasurement } from '@/domain/invoiceType/calculators';
import { PRICING_METHOD_OPTIONS, getInvoiceTypeDefinition, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { draftCustomFieldKeys, resolveInvoiceFieldConfig } from '@/domain/invoiceType/types';
import type { RootStackParamList } from '@/navigation/types';
import { InvoiceCurrencyProvider } from '@/state/currencyContext';
import { useInvoiceDraftStore } from '@/state/invoiceDraftStore';
import { useInvoiceSettingsStore } from '@/state/invoiceSettingsStore';
import { useInvoiceTypeStore } from '@/state/invoiceTypeStore';
import { toast } from '@/state/toastStore';
import { surfaces } from '@/theme/surfaces';
import { useStableKeys } from '@/lib/useStableKeys';
import { makeStyles, useTheme } from '@/theme/theme';

import { SHOW_CATALOG_ADD_BUTTON } from './invoiceItemsVisibility';

type Props = NativeStackScreenProps<RootStackParamList, 'CreateInvoiceItems'>;

const ITEMS_GAP = 8;
/** New lines are added from another screen, so wait until that one has mostly slid away. */
const ROW_ENTER_DELAY_MS = 200;

/**
 * "Create Invoice – Items", restyled to match the Stitch "Line Items"
 * design: a real Step 2 of 3 progress tracker, a "Bill to" client chip, the
 * Pricing Method card, line-item cards with running totals, and a fixed
 * bottom action bar with the Subtotal/VAT/Total summary and "Continue to Review".
 *
 * Fields on each line dynamically follow the invoice's selected Pricing
 * Method (`resolveInvoiceFieldConfig`) — this screen never hard-codes which
 * fields exist. Also reused, unchanged, as the items-editing step for Edit
 * Invoice and Duplicate Invoice (both seed `invoiceDraftStore` before
 * navigating here) — hence "Step 2 of 3" only renders in `create` mode; an
 * in-progress edit/duplicate isn't a fresh 3-step wizard.
 *
 * Discount and tax are per-*line* (`InvoiceItemSnapshot.discountPercent`/
 * `taxPercent`, edited via Edit Invoice Line). The Stitch mock's "Standard VAT (20%) applied automatically" toggle implies
 * one invoice-wide tax switch; this app's real tax is per-line (and often
 * per-method-default from the catalog item), so it isn't reproduced as a
 * single toggle — the real per-line tax is what `InvoiceTotalsSummary`'s VAT
 * row below already sums for real.
 */
export function CreateInvoiceItemsScreen({ navigation }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const draft = useInvoiceDraftStore();
  const { selection, load: loadInvoiceType } = useInvoiceTypeStore();
  const { settings: invoiceSettings, load: loadInvoiceSettings } = useInvoiceSettingsStore();

  useEffect(() => {
    loadInvoiceType();
    loadInvoiceSettings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fieldConfig = resolveInvoiceFieldConfig({
    invoiceTypeId: draft.invoiceTypeId,
    customFieldKeys: draftCustomFieldKeys(draft, selection),
  });

  const totals = calculateInvoiceTotals(draft.items.map(toLineCalcInput), draft.invoiceTypeId);
  const lineKeys = useStableKeys(draft.items);

  /**
   * §19 of the brief: an invoice with zero items can switch Pricing Method
   * freely; one with items already entered must confirm first, and only a
   * same-family switch (General ↔ Quantity ↔ Service — see
   * `canSafelyConvertPricingMethod`) reuses the entered values afterwards.
   * Anything else has no safe conversion (a length × width has no
   * equivalent weight), so confirming clears the lines instead of silently
   * reinterpreting them — never a corrupted calculation.
   */
  const applyInvoiceTypeChange = (invoiceTypeId: InvoiceTypeId) => {
    const newConfig = resolveInvoiceFieldConfig({
      invoiceTypeId,
      customFieldKeys: draftCustomFieldKeys(draft, selection),
    });
    if (canSafelyConvertPricingMethod(draft.invoiceTypeId, invoiceTypeId)) {
      draft.items.forEach((line, index) => {
        draft.updateLine(index, reconcileInvoiceLineWithFieldConfig(line, newConfig));
      });
    } else {
      // No safe field-by-field conversion exists between these two methods
      // (see `canSafelyConvertPricingMethod`) — clear every line rather than
      // leave stale, now-meaningless measurements around. `removeLine(0)`
      // repeated for the original count always removes the current head,
      // regardless of how the store re-renders in between.
      for (let i = 0; i < draft.items.length; i += 1) {
        draft.removeLine(0);
      }
    }
    draft.setInvoiceType(invoiceTypeId);
  };

  const handleInvoiceTypeChange = (invoiceTypeId: InvoiceTypeId) => {
    if (invoiceTypeId === draft.invoiceTypeId) {
      return;
    }
    if (draft.items.length === 0) {
      applyInvoiceTypeChange(invoiceTypeId);
      return;
    }
    const safe = canSafelyConvertPricingMethod(draft.invoiceTypeId, invoiceTypeId);
    const newLabel = getInvoiceTypeDefinition(invoiceTypeId).label;
    Alert.alert(
      'Change pricing method?',
      safe
        ? `Changing the pricing method will affect all existing invoice items. Do you want to continue?`
        : `Changing to "${newLabel}" pricing isn't compatible with the items already on this invoice — they'll be removed so the invoice can't end up with mismatched calculations. Do you want to continue?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: safe ? 'default' : 'destructive',
          onPress: () => {
            applyInvoiceTypeChange(invoiceTypeId);
            toast.success(safe ? `Pricing method changed to ${newLabel}` : `Pricing method changed to ${newLabel} — items cleared`);
          },
        },
      ],
    );
  };

  const handleAddFromCatalog = () => {
    navigation.navigate('ItemList', {
      requiredPricingMethodId: draft.invoiceTypeId,
      onSelectItem: (item) => {
        draft.addLine(invoiceLineFromItem(item, fieldConfig, invoiceSettings?.defaultTaxRate ?? null));
        toast.success(`"${item.name}" added to invoice`);
      },
    });
  };

  const handleAddManualLine = () => {
    navigation.navigate('EditInvoiceLine', { lineIndex: null });
  };

  const handleRemoveLine = (index: number) => {
    const line = draft.items[index];
    Alert.alert('Remove line', `Remove "${line.itemName || 'this line'}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          draft.removeLine(index);
          toast.success('Line item removed');
        },
      },
    ]);
  };

  const handleContinue = () => {
    if (draft.items.length === 0) {
      toast.error({ title: 'Add at least one item', message: 'An invoice needs at least one line item before you continue.' });
      return;
    }
    navigation.navigate('InvoiceReview');
  };

  if (!draft.customer) {
    return (
      <View style={styles.centered} testID="create-invoice-items-no-customer">
        <Text style={styles.errorText}>No customer selected for this invoice.</Text>
        <ActionButton label="Go back" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  return (
    <InvoiceCurrencyProvider currency={draft.currency}>
      <View style={styles.screen}>
        {draft.mode === 'create' && (
          <View style={styles.stepBar}>
            <View style={styles.stepBarTopRow}>
              <View style={styles.stepBadgeRow}>
                <View style={styles.stepNumber}>
                  <Text style={styles.stepNumberText}>2</Text>
                </View>
                <Text style={styles.stepLabel}>Step 2 of 3</Text>
              </View>
              <Text style={styles.stepNextLabel}>Next: Payment &amp; Review</Text>
            </View>
            <View style={styles.stepProgressRow}>
              <View style={[styles.stepSegment, styles.stepSegmentDone]} />
              <View style={[styles.stepSegment, styles.stepSegmentDone]} />
              <View style={styles.stepSegment} />
            </View>
          </View>
        )}

        <KeyboardAvoidingScreen
          contentContainerStyle={styles.content}
          testID="create-invoice-items-screen"
          footer={
            <BottomActionBar
              primary={{
                label: 'Continue to review',
                icon: 'arrow-right',
                onPress: handleContinue,
                testID: 'action-continue-to-review',
              }}
            >
              {draft.items.length > 0 && <InvoiceTotalsSummary totals={totals} testID="invoice-items-totals" />}
            </BottomActionBar>
          }
        >
          <View style={styles.customerRow}>
            <View style={styles.customerIcon}>
              <Feather name="briefcase" size={16} color={colors.primary} />
            </View>
            <View style={styles.customerTextCol}>
              <Text style={styles.customerLabel}>BILL TO</Text>
              <Text style={styles.customerName}>
                {draft.customer.name}
              </Text>
            </View>
          </View>

          {draft.mode === 'edit' ? (
            // The pricing method is fixed once an invoice is saved (`Invoice.invoiceTypeId`'s
            // doc comment) — `InvoiceUpdateInput` doesn't even accept a new one, so
            // showing an interactive picker here would let the user "change" a value
            // that's silently ignored at save time. A read-only summary instead.
            <View style={styles.readonlyCard} testID="invoice-type-readonly">
              <Text style={styles.customerLabel}>Pricing Method</Text>
              <Text style={styles.customerName}>{getInvoiceTypeDefinition(draft.invoiceTypeId).label}</Text>
            </View>
          ) : (
            <View style={styles.card}>
              <DropdownPicker
                label="Pricing Method"
                options={PRICING_METHOD_OPTIONS}
                value={draft.invoiceTypeId}
                onChange={handleInvoiceTypeChange}
                testID="invoice-type-picker"
              />
            </View>
          )}

          <View style={styles.itemsSection}>
            <View style={styles.itemsHeaderRow}>
              <View style={styles.itemsHeaderLeft}>
                <Text style={styles.sectionTitle}>Invoice Items</Text>
                <Text style={styles.itemsCountText}>
                  ({draft.items.length} item{draft.items.length === 1 ? '' : 's'} added)
                </Text>
              </View>
            </View>

            <AnimatedRows gap={ITEMS_GAP} enterDelay={ROW_ENTER_DELAY_MS}>
              {draft.items.length === 0 && (
                <View key="empty" style={styles.emptyCard}>
                  <View style={styles.emptyIconCircle}>
                    <Feather name="package" size={22} color={colors.textMuted} />
                  </View>
                  <Text style={styles.emptyTitle} testID="invoice-items-empty">
                    No items added yet
                  </Text>
                  <Text style={styles.emptySubtitle}>Tap "Add Line Item" below to add what you sold.</Text>
                </View>
              )}
              {draft.items.map((line, index) => {
                const calc = calculateLineTotal(toLineCalcInput(line), draft.invoiceTypeId);
                return (
                  <InvoiceLineRow
                    key={lineKeys[index]}
                    itemName={line.itemName}
                    quantity={line.quantity}
                    unit={line.unit}
                    measurementLabel={describeLineMeasurement(draft.invoiceTypeId, line)}
                    priceMode={line.priceMode}
                    unitPrice={line.unitPrice}
                    lineTotal={calc.lineTotal}
                    discountPercent={line.discountPercent}
                    taxPercent={line.taxPercent}
                    onPress={() => navigation.navigate('EditInvoiceLine', { lineIndex: index })}
                    onEdit={() => navigation.navigate('EditInvoiceLine', { lineIndex: index })}
                    onDelete={() => handleRemoveLine(index)}
                    testID={`invoice-line-${index}`}
                  />
                );
              })}
            </AnimatedRows>

            {SHOW_CATALOG_ADD_BUTTON && (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Add Line Item"
                testID="action-add-item"
                onPress={handleAddFromCatalog}
                style={({ pressed }) => [styles.addItemButton, pressed && styles.pressed]}
              >
                <Feather name="plus-circle" size={18} color={colors.primary} />
                <Text style={styles.addItemButtonText}>Add Line Item</Text>
              </PressableScale>
            )}
            {/* The custom-line flow, now the one visible way to add a line — labelled
                simply "Add Line Item" and styled as the primary add button. */}
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Add Line Item"
              testID="action-add-manual-line"
              onPress={handleAddManualLine}
              style={({ pressed }) => [styles.addItemButton, pressed && styles.pressed]}
            >
              <Feather name="plus-circle" size={18} color={colors.primary} />
              <Text style={styles.addItemButtonText}>Add Line Item</Text>
            </PressableScale>
          </View>
        </KeyboardAvoidingScreen>
      </View>
    </InvoiceCurrencyProvider>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 24 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { color: colors.danger, fontWeight: '600' },
  pressed: { opacity: 0.75 },

  stepBar: { padding: 16, paddingBottom: 10, gap: 8, backgroundColor: colors.background },
  stepBarTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepNumber: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  stepNumberText: { fontSize: 10, fontWeight: '700', color: colors.primaryText },
  stepLabel: { fontSize: 11, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.4 },
  stepNextLabel: { fontSize: 11, color: colors.textMuted },
  stepProgressRow: { flexDirection: 'row', gap: 6 },
  stepSegment: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  stepSegmentDone: { backgroundColor: colors.primary },

  customerRow: {
    ...surfaces.row(colors),
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
  },
  customerIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  customerTextCol: { flex: 1, minWidth: 0 },
  customerLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.4 },
  customerName: { fontSize: 15, fontWeight: '700', color: colors.text, marginTop: 1, flexShrink: 1 },

  card: {
    ...surfaces.card(colors),
    padding: 14,
  },
  readonlyCard: {
    ...surfaces.card(colors),
    padding: 14,
    gap: 4,
  },

  itemsSection: { gap: ITEMS_GAP },
  itemsHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  itemsHeaderLeft: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexShrink: 1 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  itemsCountText: { fontSize: 12, color: colors.textMuted },

  emptyCard: { ...surfaces.card(colors), alignItems: 'center', gap: 4, padding: 24 },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  emptySubtitle: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },

  addItemButton: {
    ...surfaces.flat(colors),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  addItemButtonText: { fontSize: 14, fontWeight: '700', color: colors.primary },
}));

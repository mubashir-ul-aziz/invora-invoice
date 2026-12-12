import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { getInvoiceTypeDefinition } from '@/domain/invoiceType/invoiceTypeRegistry';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { formatUnitPrice } from '@/domain/business/currency';
import type { Item } from '@/domain/item/types';
import { useCurrencyCode, useFormatMoney } from '@/state/currencyContext';
import { MIN_TOUCH_TARGET, spacing } from '@/theme/colors';
import { makeStyles, makeThemed, useTheme } from '@/theme/theme';

interface Props {
  item: Item;
  onPress: () => void;
  onEdit: () => void;
  onDelete: () => void;
  testID?: string;
}

/** Per-Pricing-Method icon + tint, matching the Stitch mock's varied per-category card icons — picked deterministically from `invoiceTypeId` so a method always renders the same way. Exported so other Pricing-Method displays (e.g. `InvoiceTypeCard`) reuse the same mapping instead of redefining it. */
export const useMethodStyles = makeThemed(
  (colors): Record<InvoiceTypeId, { icon: keyof typeof Feather.glyphMap; bg: string; fg: string }> => ({
    general: { icon: 'box', bg: colors.tintBlue, fg: colors.primary },
    quantity: { icon: 'hash', bg: colors.tintBlue, fg: colors.primary },
    weight: { icon: 'anchor', bg: colors.tintSlate, fg: colors.onTintSlate },
    length: { icon: 'move', bg: colors.tintSlate, fg: colors.onTintSlate },
    area: { icon: 'square', bg: colors.tintSlate, fg: colors.onTintSlate },
    volume: { icon: 'archive', bg: colors.tintSlate, fg: colors.onTintSlate },
    time: { icon: 'clock', bg: colors.tintGreen, fg: colors.onTintGreen },
    service: { icon: 'tool', bg: colors.tintGreen, fg: colors.onTintGreen },
    custom: { icon: 'sliders', bg: colors.tintNavy, fg: colors.onTintNavy },
  }),
);

/**
 * One card on the Items List screen — Stitch's "Items Catalog" row: a
 * Pricing-Method icon, name, SKU/method detail line, a unit + tax badge row,
 * the price, and edit/delete actions.
 */
export function ItemListRow({ item, onPress, onEdit, onDelete, testID }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const methodDef = getInvoiceTypeDefinition(item.invoiceTypeId);
  const methodStyle = useMethodStyles()[item.invoiceTypeId];
  const formatMoney = useFormatMoney();
  const currencyCode = useCurrencyCode();
  // M-07: a unit price keeps the up-to-4 decimals it was saved with (1.1234 → "$1.1234", not "$1.12"), as the line
  // editor shows it. A "Total price" item's price is a money total, so it stays at 2 decimals.
  const priceText =
    item.priceMode === 'total' ? formatMoney(item.defaultPrice) : formatUnitPrice(item.defaultPrice, currencyCode);

  const detailParts = [item.sku ? `SKU ${item.sku}` : null, methodDef.label].filter(Boolean);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.name}
      testID={testID}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={[styles.icon, { backgroundColor: methodStyle.bg }]}>
        <Feather name={methodStyle.icon} size={18} color={methodStyle.fg} />
      </View>

      <View style={styles.info}>
        <Text style={styles.name} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {detailParts.join(' · ')}
        </Text>
        <View style={styles.badgeRow}>
          {item.priceMode === 'total' ? (
            <View style={styles.unitBadge}>
              <Text style={styles.unitBadgeText}>Total price</Text>
            </View>
          ) : (
            !!item.unit && (
              <View style={styles.unitBadge}>
                <Text style={styles.unitBadgeText}>per {item.unit}</Text>
              </View>
            )
          )}
          <Text style={styles.taxText}>{item.taxExempt ? 'Tax exempt' : item.taxRate != null ? `Tax: ${item.taxRate}%` : 'No tax set'}</Text>
        </View>
      </View>

      <View style={styles.valueBlock}>
        <Text style={styles.price}>{priceText}</Text>
      </View>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit ${item.name}`}
          testID={testID ? `${testID}-edit` : undefined}
          onPress={onEdit}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
        >
          <Feather name="edit-2" size={15} color={colors.textMuted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete ${item.name}`}
          testID={testID ? `${testID}-delete` : undefined}
          onPress={onDelete}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
        >
          <Feather name="trash-2" size={15} color={colors.danger} />
        </Pressable>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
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
  pressed: { opacity: 0.7 },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 },
  info: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: 15, fontWeight: '600', color: colors.text },
  detail: { fontSize: 12, color: colors.textMuted },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  unitBadge: { backgroundColor: colors.background, borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  unitBadgeText: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  taxText: { fontSize: 11, color: colors.textMuted },
  valueBlock: { alignItems: 'flex-end', gap: 3, flexShrink: 0, paddingLeft: 4 },
  price: { fontSize: 16, fontWeight: '700', color: colors.text },
  // Same as `CustomerListRow`: full-size targets side by side with a real gap, no overlapping hitSlop.
  actions: { flexDirection: 'row', gap: spacing.sm, flexShrink: 0 },
  actionButton: {
    width: MIN_TOUCH_TARGET,
    height: MIN_TOUCH_TARGET,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));

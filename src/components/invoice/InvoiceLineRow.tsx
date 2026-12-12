import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/shared/ScaledText';

import { formatUnitPrice } from '@/domain/business/currency';
import type { PriceMode } from '@/domain/invoice/types';
import { formatMeasure } from '@/domain/shared/numberDisplay';
import { useCurrencyCode, useFormatMoney } from '@/state/currencyContext';
import { actionHitSlop, ICON_ACTION_SIZE, spacing } from '@/theme/colors';
import { makeStyles, useTheme } from '@/theme/theme';

interface Props {
  itemName: string;
  quantity: number | null;
  unit: string | null;
  /** Absent means `'unit'`. A `'total'` line shows its measurement with a "Total item price" tag instead of `quantity × unit price`, since no unit price exists for it. */
  priceMode?: PriceMode;
  unitPrice: number;
  /**
   * Method-aware measurement description (e.g. "5m × 4m (20 m²)" for an AREA
   * line, "25 kg" for WEIGHT — see `describeLineMeasurement`). When given,
   * this replaces the generic "quantity unit" reading below it, since a
   * measured line's calculation is the whole point of showing it.
   */
  measurementLabel?: string | null;
  /** Already computed by `domain/invoice/calculations.ts` — this row never does the math itself. */
  lineTotal: number;
  /** Shown in the subtitle (M-06) so "1 × $100.00 … $94.50" visibly multiplies out. Null/0 = none. */
  discountPercent?: number | null;
  taxPercent?: number | null;
  onPress?: () => void;
  /**
   * Edit-pencil icon button, opening the same Edit Invoice Line screen as
   * `onPress` — a more discoverable, explicit affordance alongside the row
   * already being tappable as a whole.
   */
  onEdit?: () => void;
  onDelete?: () => void;
  testID?: string;
}

/**
 * One invoice line, used on Create Invoice – Items, Invoice Review, and
 * Invoice Detail (read-only there — no `onEdit`/`onDelete` passed). Restyled
 * to match the Stitch line-item card: name + total up top, a measurement
 * chip below, and the edit/delete icon buttons stacked vertically on the
 * card's right edge.
 *
 * Stitch's mock also shows a per-item "category" tag (e.g. "Materials &
 * Supplies") — `InvoiceItemSnapshot` has no category field, so it isn't
 * reproduced rather than inventing a value.
 */
export function InvoiceLineRow({
  itemName,
  quantity,
  unit,
  priceMode,
  unitPrice,
  measurementLabel,
  lineTotal,
  discountPercent,
  taxPercent,
  onPress,
  onEdit,
  onDelete,
  testID,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const formatMoney = useFormatMoney();
  // A unit price keeps its up-to-4 decimals ("× $1.1234"), so the row multiplies out to its total (QA BUG-03).
  const currencyCode = useCurrencyCode();
  const formatPrice = (amount: number) => formatUnitPrice(amount, currencyCode);
  const quantityLabel = measurementLabel ?? (quantity != null ? `${formatNumber(quantity)}${unit ? ` ${unit}` : ''}` : null);
  const baseSubtitle =
    priceMode === 'total'
      ? quantityLabel
        ? `${quantityLabel} · Total item price`
        : 'Total item price'
      : quantityLabel
        ? `${quantityLabel} × ${formatPrice(unitPrice)}`
        : `${formatPrice(unitPrice)} each`;
  const adjustments = describeLineAdjustments(discountPercent, taxPercent);
  const subtitle = adjustments ? `${baseSubtitle} · ${adjustments}` : baseSubtitle;

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `Edit ${itemName || 'line item'}` : undefined}
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, pressed && !!onPress && styles.pressed]}
    >
      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.name} numberOfLines={2}>
            {itemName || 'Untitled line'}
          </Text>
          <Text style={styles.total} numberOfLines={1}>
            {formatMoney(lineTotal)}
          </Text>
        </View>
        <View style={styles.subtitleChip}>
          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>
      </View>
      {(!!onEdit || !!onDelete) && (
        <View style={styles.actions}>
          {!!onEdit && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${itemName || 'line item'}`}
              testID={testID ? `${testID}-quantity` : undefined}
              onPress={onEdit}
              hitSlop={actionHitSlop('top')}
              style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
            >
              <Feather name="edit-2" size={15} color={colors.primary} />
            </Pressable>
          )}
          {!!onDelete && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove ${itemName || 'line item'}`}
              testID={testID ? `${testID}-delete` : undefined}
              onPress={onDelete}
              hitSlop={actionHitSlop('bottom')}
              style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
            >
              <Feather name="trash-2" size={15} color={colors.danger} />
            </Pressable>
          )}
        </View>
      )}
    </Pressable>
  );
}

/**
 * "−10% · +5% tax" — the per-line discount and tax that sit between `quantity × unit price` and the line total
 * (M-06). Null when the line has neither.
 */
export function describeLineAdjustments(
  discountPercent: number | null | undefined,
  taxPercent: number | null | undefined,
): string | null {
  const parts: string[] = [];
  if (discountPercent) parts.push(`−${formatMeasure(discountPercent)}%`);
  if (taxPercent) parts.push(`+${formatMeasure(taxPercent)}% tax`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** Full precision (QA BUG-03) — the line is priced from this exact quantity, so it must be shown as such. */
function formatNumber(value: number): string {
  return formatMeasure(value);
}

const useStyles = makeStyles((colors) => ({
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 12,
    // Content on the left, the stacked edit/delete buttons on the right edge.
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  pressed: { opacity: 0.7 },
  content: { flex: 1, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  // Never squeezed or ellipsised — the name wraps instead (BUG-18).
  total: { fontSize: 15, fontWeight: '700', color: colors.text, flexShrink: 0 },
  subtitleChip: { backgroundColor: colors.background, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  subtitle: { fontSize: 12, color: colors.textMuted },
  // 20 px buttons stacked with a real gap; `actionHitSlop` widens the tap area without letting the two overlap.
  actions: { flexDirection: 'column', gap: spacing.sm, flexShrink: 0 },
  actionButton: {
    width: ICON_ACTION_SIZE,
    height: ICON_ACTION_SIZE,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));

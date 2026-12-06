import type { ItemFormOutput } from './validation';
import { EMPTY_ITEM_INPUT, type Item, type ItemInput } from './types';

/**
 * Item (or nothing, for "creating new") -> flat string-based form default values. A new item's tax rate is
 * pre-filled with the business's default tax rate, when one is set (M-22).
 */
export function itemToFormDefaults(item: Item | null, defaultTaxRate: number | null = null) {
  const input = item ?? { ...EMPTY_ITEM_INPUT, taxRate: defaultTaxRate };
  return {
    name: input.name,
    description: input.description ?? '',
    sku: input.sku ?? '',
    unit: input.unit ?? '',
    priceMode: input.priceMode ?? 'unit',
    // A new item's price opens empty with a "0.00" placeholder (M-08); the schema requires it before saving.
    defaultPrice: item ? String(item.defaultPrice ?? 0) : '',
    // An exempt item shows the Exempt chip, not its stored 0.
    taxRate: !input.taxExempt && input.taxRate != null ? String(input.taxRate) : '',
    taxExempt: !!input.taxExempt,
    weight: input.weight != null ? String(input.weight) : '',
    weightUnit: input.weightUnit ?? '',
    length: input.length != null ? String(input.length) : '',
    width: input.width != null ? String(input.width) : '',
    height: input.height != null ? String(input.height) : '',
    lengthUnit: input.lengthUnit ?? '',
    invoiceTypeId: input.invoiceTypeId,
  };
}

/** Validated flat form output -> the shape the repository expects. */
export function formValuesToItemInput(values: ItemFormOutput): ItemInput {
  return {
    name: values.name,
    description: values.description,
    sku: values.sku,
    unit: values.unit,
    defaultPrice: values.defaultPrice,
    priceMode: values.priceMode,
    // Exempt is stored explicitly, with rate 0 (M-22); an empty, non-exempt rate stays "not set" (null).
    taxRate: values.taxExempt ? 0 : values.taxRate,
    taxExempt: values.taxExempt,
    weight: values.weight,
    weightUnit: values.weightUnit,
    length: values.length,
    width: values.width,
    height: values.height,
    lengthUnit: values.lengthUnit,
    invoiceTypeId: values.invoiceTypeId,
  };
}

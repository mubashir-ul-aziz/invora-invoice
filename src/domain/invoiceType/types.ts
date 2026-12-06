import {
  ALL_FIELD_KEYS,
  ALWAYS_INCLUDED_FIELD_KEYS,
  CUSTOM_BUILDER_FIELD_KEYS,
  getFieldDefinition,
  type FieldDefinition,
  type FieldKey,
} from './fieldCatalog';
import { getInvoiceTypeDefinition, type InvoiceTypeId } from './invoiceTypeRegistry';

export type { FieldKey, FieldDefinition, InvoiceTypeId };

/**
 * The default field set a brand-new "Custom" pricing method starts from —
 * item, quantity, unit price and tax, the smallest set that still reads as
 * a real invoice line. The business owner can add/remove anything else from
 * the catalog from there.
 */
export const DEFAULT_CUSTOM_FIELD_KEYS: FieldKey[] = ['itemName', 'quantity', 'unitPrice', 'tax'];

/**
 * What's actually persisted: which pricing method is selected, plus — only
 * meaningful when that method is "custom" — which fields were chosen for it.
 * This is the "proper domain model" the brief asks for: screens never read
 * or write raw strings/columns, only this shape.
 */
export interface InvoiceTypeSelection {
  invoiceTypeId: InvoiceTypeId;
  /**
   * Field keys chosen for the "custom" method, in display order. Only used by the Custom method, but kept while a
   * fixed method is selected (M-05), so switching to Weight and back doesn't lose the Custom field set.
   */
  customFieldKeys: FieldKey[];
  updatedAt: string;
}

export type InvoiceTypeSelectionInput = Omit<InvoiceTypeSelection, 'updatedAt'>;

export const EMPTY_INVOICE_TYPE_SELECTION_INPUT: InvoiceTypeSelectionInput = {
  invoiceTypeId: 'general',
  customFieldKeys: DEFAULT_CUSTOM_FIELD_KEYS,
};

/**
 * The resolved, ready-to-render field list for a selection. This is what
 * invoice-building screens/PDF rendering consume — they call
 * `resolveInvoiceFieldConfig` and map over `fields`, instead of switching on
 * `invoiceTypeId` and hard-coding a field list per case.
 */
export interface InvoiceFieldConfig {
  invoiceTypeId: InvoiceTypeId;
  fields: FieldDefinition[];
}

/**
 * De-dupes, drops unknown keys, guarantees the always-included fields are
 * present, and puts everything back in canonical catalog order — the one
 * place custom field lists get normalized, so a malformed/older persisted
 * value can never produce a broken or duplicated field list on screen.
 * Restricted to `CUSTOM_BUILDER_FIELD_KEYS` (excludes the bare unit-selector
 * fields, which only make sense paired with the fixed measurement methods).
 */
export function normalizeCustomFieldKeys(keys: FieldKey[]): FieldKey[] {
  const requested = new Set<FieldKey>(keys);
  for (const key of ALWAYS_INCLUDED_FIELD_KEYS) {
    requested.add(key);
  }
  return ALL_FIELD_KEYS.filter((key) => CUSTOM_BUILDER_FIELD_KEYS.includes(key) && requested.has(key));
}

/**
 * The Custom field keys to use for a *new* invoice line/invoice (and the
 * builder/previews): the saved selection, or `DEFAULT_CUSTOM_FIELD_KEYS` when
 * Custom has never been configured (fresh install, or a fixed method saved,
 * which persists no custom keys). A saved Custom selection is never empty —
 * `normalizeCustomFieldKeys` always keeps the always-included fields — so an
 * absent/empty list can only mean "not configured", never an intentional
 * choice (BUG-04).
 */
export function resolveCustomFieldKeys(
  selection: Pick<InvoiceTypeSelectionInput, 'customFieldKeys'> | null | undefined,
): FieldKey[] {
  const keys = selection?.customFieldKeys;
  return keys && keys.length > 0 ? keys : DEFAULT_CUSTOM_FIELD_KEYS;
}

/**
 * The Custom field keys an *existing* invoice renders and edits with: its
 * own frozen snapshot — even an empty one — so changing the business's
 * selection (or its defaults) never alters an invoice already issued.
 * Invoices from before snapshots existed (`null`) keep their long-standing
 * fallback to the saved selection exactly as stored.
 */
export function existingInvoiceCustomFieldKeys(
  frozen: FieldKey[] | null | undefined,
  selection: Pick<InvoiceTypeSelectionInput, 'customFieldKeys'> | null | undefined,
): FieldKey[] {
  return frozen ?? selection?.customFieldKeys ?? [];
}

/** Which of the two above applies to an in-progress invoice draft: editing an existing invoice uses its snapshot; create/duplicate save a fresh one. */
export function draftCustomFieldKeys(
  draft: { mode: 'create' | 'edit' | 'duplicate' | null; frozenCustomFieldKeys: FieldKey[] | null },
  selection: Pick<InvoiceTypeSelectionInput, 'customFieldKeys'> | null | undefined,
): FieldKey[] {
  return draft.mode === 'edit'
    ? existingInvoiceCustomFieldKeys(draft.frozenCustomFieldKeys, selection)
    : resolveCustomFieldKeys(selection);
}

/** Resolves a persisted selection into the concrete list of fields to render. */
export function resolveInvoiceFieldConfig(
  selection: InvoiceTypeSelectionInput,
): InvoiceFieldConfig {
  const definition = getInvoiceTypeDefinition(selection.invoiceTypeId);
  const keys = definition.fields ?? normalizeCustomFieldKeys(selection.customFieldKeys);
  return {
    invoiceTypeId: selection.invoiceTypeId,
    fields: keys.map(getFieldDefinition),
  };
}

/**
 * A field's label, with the owning pricing method's own wording (e.g. TIME's
 * `quantity` field reading "Duration") applied on top of the generic
 * catalog label — the one place that override is resolved, instead of every
 * screen re-checking `fieldLabelOverrides` itself.
 */
export function getFieldLabel(invoiceTypeId: InvoiceTypeId, key: FieldKey): string {
  const definition = getInvoiceTypeDefinition(invoiceTypeId);
  return definition.fieldLabelOverrides?.[key] ?? getFieldDefinition(key).label;
}

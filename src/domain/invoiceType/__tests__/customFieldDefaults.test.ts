import {
  DEFAULT_CUSTOM_FIELD_KEYS,
  draftCustomFieldKeys,
  existingInvoiceCustomFieldKeys,
  resolveCustomFieldKeys,
  resolveInvoiceFieldConfig,
} from '../types';
import { selectionToCustomFormDefaults } from '../formMapping';

/** BUG-04 — a never-configured Custom method must use `DEFAULT_CUSTOM_FIELD_KEYS`, not an empty field set. */
describe('Custom field defaults (BUG-04)', () => {
  it('uses the documented defaults when nothing is configured (fresh install / fixed method saved)', () => {
    expect(DEFAULT_CUSTOM_FIELD_KEYS).toEqual(['itemName', 'quantity', 'unitPrice', 'tax']);
    expect(resolveCustomFieldKeys(null)).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);
    expect(resolveCustomFieldKeys(undefined)).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);
    expect(resolveCustomFieldKeys({ customFieldKeys: [] })).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);
  });

  it('resolves to Item Name, Quantity, Unit Price and Tax fields', () => {
    const config = resolveInvoiceFieldConfig({ invoiceTypeId: 'custom', customFieldKeys: resolveCustomFieldKeys(null) });
    expect(config.fields.map((field) => field.key)).toEqual(['itemName', 'quantity', 'unitPrice', 'tax']);
  });

  it('keeps an intentional saved selection, including one without Quantity or Tax', () => {
    expect(resolveCustomFieldKeys({ customFieldKeys: ['itemName', 'unitPrice'] })).toEqual(['itemName', 'unitPrice']);
    expect(resolveCustomFieldKeys({ customFieldKeys: ['itemName', 'weight', 'unitPrice'] })).toEqual([
      'itemName',
      'weight',
      'unitPrice',
    ]);
  });

  it('existing invoices keep their frozen snapshot — even an empty one — over any selection or default', () => {
    expect(existingInvoiceCustomFieldKeys([], null)).toEqual([]);
    expect(existingInvoiceCustomFieldKeys(['itemName', 'unitPrice'], { customFieldKeys: ['itemName', 'quantity', 'unitPrice'] })).toEqual([
      'itemName',
      'unitPrice',
    ]);
  });

  it('pre-snapshot invoices keep falling back to the selection exactly as stored', () => {
    expect(existingInvoiceCustomFieldKeys(null, { customFieldKeys: ['itemName', 'quantity', 'unitPrice'] })).toEqual([
      'itemName',
      'quantity',
      'unitPrice',
    ]);
    expect(existingInvoiceCustomFieldKeys(null, null)).toEqual([]);
  });

  it('a draft edits with the invoice snapshot, but creates/duplicates with the resolved defaults', () => {
    expect(draftCustomFieldKeys({ mode: 'edit', frozenCustomFieldKeys: [] }, null)).toEqual([]);
    expect(draftCustomFieldKeys({ mode: 'create', frozenCustomFieldKeys: null }, null)).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);
    expect(draftCustomFieldKeys({ mode: 'duplicate', frozenCustomFieldKeys: null }, { customFieldKeys: [] })).toEqual(
      DEFAULT_CUSTOM_FIELD_KEYS,
    );
    expect(draftCustomFieldKeys({ mode: null, frozenCustomFieldKeys: null }, null)).toEqual(DEFAULT_CUSTOM_FIELD_KEYS);
  });

  it('the Custom builder starts from the same defaults the invoice flow uses', () => {
    const defaults = selectionToCustomFormDefaults(null);
    const checked = Object.entries(defaults)
      .filter(([, on]) => on)
      .map(([key]) => key);
    expect(checked.sort()).toEqual([...DEFAULT_CUSTOM_FIELD_KEYS].sort());
  });
});

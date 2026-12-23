import { create } from 'zustand';

import type { Customer } from '@/domain/customer/types';
import { paymentTermsDaysFromText } from '@/domain/business/types';
import { addDaysIso, todayIsoDate } from '@/domain/invoice/formMapping';
import {
  invoiceItemInputFromSnapshot,
  type Invoice,
  type InvoiceItemInput,
} from '@/domain/invoice/types';
import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';

export type InvoiceDraftMode = 'create' | 'edit' | 'duplicate';

/**
 * Transient, in-progress invoice state shared across the Create Invoice
 * flow's screens (Customer → Items → Review) and Edit/Duplicate Invoice —
 * "app/UI state" per `MVP_BUILD_PLAN.md` §2 (Zustand), not domain data. The
 * local database remains the source of truth once `invoiceStore.create()`/
 * `update()` actually persists it; this store only exists so React
 * Navigation's separate screen components can share one draft without
 * threading it through route params.
 */
interface InvoiceDraftState {
  mode: InvoiceDraftMode | null;
  /** Set only in `'edit'` mode — which existing invoice `invoiceStore.update()` should target. */
  editingInvoiceId: string | null;
  customer: Customer | null;
  invoiceTypeId: InvoiceTypeId;
  issueDate: string;
  dueDate: string | null;
  notes: string | null;
  terms: string | null;
  /**
   * Currency of the invoice being edited/duplicated (`Invoice.currency`), so
   * the line editor and Review show its amounts in that currency. Null for a
   * brand-new invoice — it takes the business's currency when saved.
   */
  currency: string | null;
  /**
   * The edited invoice's frozen Custom field keys (`Invoice.customFieldKeys`),
   * so editing it shows the same fields its PDF does — see
   * `draftCustomFieldKeys`. Null for create/duplicate (they freeze the
   * current selection when saved) and for invoices that predate snapshots.
   */
  frozenCustomFieldKeys: FieldKey[] | null;
  /**
   * Ids of the saved payment methods ticked for this invoice (`domain/paymentMethod`). Null = not decided yet:
   * Review fills in the default for a new invoice. For an edited invoice it starts as the ids of its frozen methods.
   */
  paymentMethodIds: string[] | null;
  /**
   * Edit only: whether the owner changed the ticks. Untouched, the invoice keeps the exact payment details it was
   * issued with (or the legacy bank account, for an invoice from before payment methods).
   */
  paymentMethodsTouched: boolean;
  items: InvoiceItemInput[];

  /** Begins a brand-new invoice. The customer is set separately, once picked. `dueDate`, when given, prefills from the business's default payment terms. */
  startCreate: (params: { invoiceTypeId: InvoiceTypeId; terms?: string | null; dueDate?: string | null }) => void;
  /** Loads an existing invoice for editing — customer and invoice type are fixed (see `InvoiceUpdateInput`). */
  startEdit: (invoice: Invoice, customer: Customer | null) => void;
  /** Loads a copy of an existing invoice as the starting point for a brand-new one: fresh dates, a fresh number once saved. */
  /**
   * `defaultPaymentTermsDays` (the business default) sets the new due date when the copied terms aren't
   * "Net N" / "Due on receipt" text (M-16).
   */
  startDuplicate: (invoice: Invoice, customer: Customer | null, defaultPaymentTermsDays?: number | null) => void;
  setCustomer: (customer: Customer) => void;
  setInvoiceType: (invoiceTypeId: InvoiceTypeId) => void;
  setDetails: (details: { issueDate: string; dueDate: string | null; notes: string | null; terms: string | null }) => void;
  /** Appends a line and returns its index, so the caller can navigate straight to editing it. */
  addLine: (line: InvoiceItemInput) => number;
  updateLine: (index: number, line: InvoiceItemInput) => void;
  removeLine: (index: number) => void;
  /** Ticks the given saved payment methods (at most `MAX_PAYMENT_METHODS_PER_INVOICE`; Review enforces it). */
  setPaymentMethodIds: (ids: string[]) => void;
  reset: () => void;
}

const INITIAL_STATE: Pick<
  InvoiceDraftState,
  | 'mode'
  | 'editingInvoiceId'
  | 'customer'
  | 'invoiceTypeId'
  | 'issueDate'
  | 'dueDate'
  | 'notes'
  | 'terms'
  | 'currency'
  | 'frozenCustomFieldKeys'
  | 'paymentMethodIds'
  | 'paymentMethodsTouched'
  | 'items'
> = {
  mode: null,
  editingInvoiceId: null,
  customer: null,
  invoiceTypeId: 'general',
  issueDate: todayIsoDate(),
  dueDate: null,
  notes: null,
  terms: null,
  currency: null,
  frozenCustomFieldKeys: null,
  paymentMethodIds: null,
  paymentMethodsTouched: false,
  items: [],
};

export const useInvoiceDraftStore = create<InvoiceDraftState>((set, get) => ({
  ...INITIAL_STATE,

  startCreate: ({ invoiceTypeId, terms, dueDate }) => {
    set({
      ...INITIAL_STATE,
      mode: 'create',
      invoiceTypeId,
      issueDate: todayIsoDate(),
      terms: terms ?? null,
      dueDate: dueDate ?? null,
    });
  },

  startEdit: (invoice, customer) => {
    set({
      mode: 'edit',
      editingInvoiceId: invoice.id,
      customer,
      invoiceTypeId: invoice.invoiceTypeId,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      notes: invoice.notes,
      terms: invoice.terms,
      currency: invoice.currency ?? null,
      frozenCustomFieldKeys: invoice.customFieldKeys ?? null,
      items: invoice.items.map(invoiceItemInputFromSnapshot),
      // An invoice from before payment methods (null) starts with nothing ticked and keeps its legacy bank line.
      paymentMethodIds: (invoice.paymentMethods ?? []).map((method) => method.id),
      paymentMethodsTouched: false,
    });
  },

  startDuplicate: (invoice, customer, defaultPaymentTermsDays = null) => {
    // The copy is issued today, so its due date is recomputed from the terms it carries ("Net 15" → today + 15),
    // falling back to the business's default terms (M-16) — never left blank beside "Net N" terms.
    const issueDate = todayIsoDate();
    const termsDays = paymentTermsDaysFromText(invoice.terms) ?? defaultPaymentTermsDays;
    set({
      mode: 'duplicate',
      editingInvoiceId: null,
      customer,
      invoiceTypeId: invoice.invoiceTypeId,
      issueDate,
      dueDate: termsDays != null ? addDaysIso(issueDate, termsDays) : null,
      notes: invoice.notes,
      terms: invoice.terms,
      currency: invoice.currency ?? null,
      frozenCustomFieldKeys: null,
      items: invoice.items.map(invoiceItemInputFromSnapshot),
      // The copy offers the same methods, where they are still saved; Review drops any that aren't.
      paymentMethodIds: invoice.paymentMethods ? invoice.paymentMethods.map((method) => method.id) : null,
      paymentMethodsTouched: false,
    });
  },

  setCustomer: (customer) => set({ customer }),

  setInvoiceType: (invoiceTypeId) => set({ invoiceTypeId }),

  setDetails: ({ issueDate, dueDate, notes, terms }) => set({ issueDate, dueDate, notes, terms }),

  setPaymentMethodIds: (ids) => set({ paymentMethodIds: ids, paymentMethodsTouched: true }),

  addLine: (line) => {
    const index = get().items.length;
    set((state) => ({ items: [...state.items, line] }));
    return index;
  },

  updateLine: (index, line) => {
    set((state) => ({
      items: state.items.map((existing, i) => (i === index ? line : existing)),
    }));
  },

  removeLine: (index) => {
    set((state) => ({ items: state.items.filter((_, i) => i !== index) }));
  },

  reset: () => set({ ...INITIAL_STATE, issueDate: todayIsoDate() }),
}));

import { create } from 'zustand';

import type { BusinessRepository } from '@/data/business/BusinessRepository';
import {
  getBusinessRepository,
  getEntitlementService,
  getInvoiceRepository,
  getPaymentTotalsRepository,
} from '@/data/container';
import type { InvoiceRepository } from '@/data/invoice/InvoiceRepository';
import type { PaymentTotalsRepository } from '@/data/paymentTotals/PaymentTotalsRepository';
import type { InvoiceCreationGate } from '@/data/subscription/EntitlementService';
import { calculateInvoiceTotals, calculateLineTotal, sumInvoiceTotals, toLineCalcInput, type InvoiceTotals } from '@/domain/invoice/calculations';
import { computeInvoiceStatus } from '@/domain/invoice/status';
import {
  EMPTY_INVOICE_FILTER,
  type Invoice,
  type InvoiceFilter,
  type InvoiceInput,
  type InvoiceStatus,
  type InvoiceUpdateInput,
} from '@/domain/invoice/types';
import { toBusinessSnapshot } from '@/domain/invoice/partySnapshot';
import type { InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { resolveCustomFieldKeys } from '@/domain/invoiceType/types';
import { INVOICE_TOTAL_LIMIT_MESSAGE, isMoneyWithinLimit, NumericLimitError } from '@/domain/shared/numericLimits';
import { InvoiceCancelledError, InvoiceHasPaymentsError, InvoiceTotalBelowPaidError } from '@/domain/invoice/errors';
import { logInvoiceSaveFailure, type InvoiceSaveStage } from '@/domain/invoice/saveDiagnostics';
import { InvoiceLimitError } from '@/domain/subscription/invoiceAccess';

import { useBusinessProfileStore } from './businessProfileStore';
import { assertBusinessWritable, isReadOnlyModeError } from './businessWriteGuard';
import { useInvoiceSettingsStore } from './invoiceSettingsStore';

/** Refusals the save screen explains to the user itself (limit reached, too large, cancelled), not failures to log. */
function isExpectedSaveOutcome(error: unknown): boolean {
  return (
    error instanceof InvoiceLimitError ||
    error instanceof NumericLimitError ||
    error instanceof InvoiceCancelledError ||
    error instanceof InvoiceTotalBelowPaidError ||
    isReadOnlyModeError(error)
  );
}

/**
 * The invoice saved under `invoiceNumber`, if its insert committed. Invoice numbers are unique (`invoice_number_idx`)
 * and each reservation is used once, so a match can only be this save's own row. A failed lookup counts as "not saved".
 */
async function findCommittedInvoice(repository: InvoiceRepository, invoiceNumber: string): Promise<Invoice | null> {
  try {
    const matches = await repository.list({ ...EMPTY_INVOICE_FILTER, searchText: invoiceNumber });
    return matches.find((candidate) => candidate.invoiceNumber === invoiceNumber) ?? null;
  } catch {
    return null;
  }
}

/**
 * Rejects a save whose calculated totals would exceed the app's money limit
 * (BUG-06) — the same `calculateLineTotal` the repository freezes. Enforced
 * here, beyond the line editor, because lines can also come from catalog
 * items and the sum of individually valid lines can still be too large.
 * Runs before anything is persisted or an invoice number is reserved.
 */
function assertInvoiceWithinLimits(items: InvoiceInput['items'], invoiceTypeId: InvoiceTypeId): void {
  const lines = items.map((line) => calculateLineTotal(toLineCalcInput(line), invoiceTypeId));
  const totals = sumInvoiceTotals(lines);
  const values = [...lines.flatMap((l) => [l.subtotal, l.lineTotal]), totals.subtotal, totals.grandTotal];
  if (!values.every(isMoneyWithinLimit)) {
    throw new NumericLimitError(INVOICE_TOTAL_LIMIT_MESSAGE);
  }
}

export type InvoiceListStatus = 'idle' | 'loading' | 'ready' | 'error';

/** An invoice bundled with the numbers/derived status every screen needs — computed once here, never re-derived inside a widget. */
export interface InvoiceWithStatus {
  invoice: Invoice;
  amountPaid: number;
  status: InvoiceStatus;
  totals: InvoiceTotals;
}

interface InvoiceState {
  status: InvoiceListStatus;
  entries: InvoiceWithStatus[];
  filter: InvoiceFilter;
  error: string | null;
  /** Merges a partial filter change (search text, status, and/or customerId) and reloads. */
  setFilter: (patch: Partial<InvoiceFilter>) => Promise<void>;
  load: () => Promise<void>;
  getById: (id: string) => Promise<Invoice | null>;
  /** Same shape as a list entry, for the Invoice Detail screen. Null if the invoice no longer exists. */
  getDetail: (id: string) => Promise<InvoiceWithStatus | null>;
  /**
   * One customer's invoices, newest first — for Customer Detail's embedded
   * invoice list. Side-effect-free (unlike `setFilter`): it never touches
   * `filter`/`entries`, so it can't fight the Invoice List screen's own
   * `customerId` scoping (see `InvoiceListScreen`'s mount/unmount effect).
   */
  listForCustomer: (customerId: string) => Promise<InvoiceWithStatus[]>;
  /**
   * Checks the plan's monthly invoice limit (rejects with `InvoiceLimitError`
   * *before* an invoice number is reserved), reserves the next invoice number,
   * then creates the invoice — see `BusinessRepository.reserveNextInvoiceNumber()`.
   */
  create: (input: InvoiceInput) => Promise<Invoice>;
  update: (id: string, input: InvoiceUpdateInput) => Promise<Invoice>;
  /** Cancels (voids) an invoice — kept with its number, lines and payments, but no longer active. See `InvoiceRepository.cancel`. */
  cancel: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

function withStatus(invoice: Invoice, amountPaid: number): InvoiceWithStatus {
  const totals = sumInvoiceTotals(invoice.items);
  const status = computeInvoiceStatus({
    grandTotal: totals.grandTotal,
    amountPaid,
    dueDate: invoice.dueDate,
    cancelledAt: invoice.cancelledAt,
  });
  return { invoice, amountPaid, status, totals };
}

/**
 * Dependencies are resolved lazily (not at module-eval time) so tests can
 * swap the repositories via `createInvoiceStore` before anything touches the
 * database — same pattern as `itemStore`/`customerStore`.
 *
 * Status filtering happens here, not inside `InvoiceRepository` — the
 * repository has no knowledge of payments (see its interface doc comment),
 * so this store fetches the search/customer-filtered list, attaches each
 * invoice's real amount paid from `PaymentTotalsRepository`, computes status
 * via the centralized `computeInvoiceStatus`, and only then applies the
 * status half of the filter.
 *
 * `creationGate` is the subscription seam (see `InvoiceCreationGate`): every
 * new invoice — whichever screen started it — passes through `create()`, so
 * this is the one place the monthly limit is enforced for real; entry-point
 * checks elsewhere are only early feedback. It's `null` by default so the
 * store stays usable without the subscription layer (e.g. in tests); the
 * app-wide singleton below wires the real one.
 */
export function createInvoiceStore(
  invoiceRepository: InvoiceRepository = getInvoiceRepository(),
  businessRepository: BusinessRepository = getBusinessRepository(),
  paymentTotalsRepository: PaymentTotalsRepository = getPaymentTotalsRepository(),
  creationGate: InvoiceCreationGate | null = null,
  /** Called after every successful create — the app refreshes the stores that preview the next invoice number (M-02). */
  onCreated: (() => void) | null = null,
) {
  // Serializes create(): the limit check, the insert and the usage counter
  // bump must not interleave, or two quick taps could both pass the check.
  let createQueue: Promise<unknown> = Promise.resolve();
  /** The filter `entries` was loaded with; null before the first load. */
  let loadedFilter: InvoiceFilter | null = null;

  return create<InvoiceState>((set, get) => ({
    status: 'idle',
    entries: [],
    filter: EMPTY_INVOICE_FILTER,
    error: null,

    setFilter: async (patch) => {
      set((state) => ({ filter: { ...state.filter, ...patch } }));
      await get().load();
    },

    load: async () => {
      const filter = get().filter;
      const { status, entries: shown } = get();
      // Keep the current list on screen while it reloads, rather than blanking it to a spinner. Not when it belongs to
      // another customer, and not when an empty list was only empty because of a different search.
      const keepShowing =
        status === 'ready' &&
        loadedFilter !== null &&
        loadedFilter.customerId === filter.customerId &&
        (shown.length > 0 || (loadedFilter.searchText === filter.searchText && loadedFilter.status === filter.status));
      set({ status: keepShowing ? 'ready' : 'loading', error: null });
      try {
        const invoices = await invoiceRepository.list(filter);
        const amounts = await paymentTotalsRepository.getTotalPaidForInvoices(
          invoices.map((invoice) => invoice.id),
        );
        const entries = invoices
          .map((invoice) => withStatus(invoice, amounts[invoice.id] ?? 0))
          .filter((entry) => filter.status === 'all' || entry.status === filter.status);
        loadedFilter = filter;
        set({ entries, status: 'ready' });
      } catch (err) {
        set({ status: 'error', error: err instanceof Error ? err.message : String(err) });
      }
    },

    getById: async (id) => invoiceRepository.getById(id),

    getDetail: async (id) => {
      const invoice = await invoiceRepository.getById(id);
      if (!invoice) {
        return null;
      }
      const amountPaid = await paymentTotalsRepository.getTotalPaid(id);
      return withStatus(invoice, amountPaid);
    },

    listForCustomer: async (customerId) => {
      const invoices = await invoiceRepository.list({ ...EMPTY_INVOICE_FILTER, customerId });
      const amounts = await paymentTotalsRepository.getTotalPaidForInvoices(
        invoices.map((invoice) => invoice.id),
      );
      return invoices.map((invoice) => withStatus(invoice, amounts[invoice.id] ?? 0));
    },

    create: (input) => {
      const run = async () => {
        let stage: InvoiceSaveStage = 'limits';
        // Set once a number is reserved and cleared once the invoice is saved: a failure in between gives it back (M-01).
        let unusedNumber: string | null = null;
        try {
          assertBusinessWritable();
          assertInvoiceWithinLimits(input.items, input.invoiceTypeId);
          stage = 'entitlement';
          await creationGate?.assertCanCreate();
          stage = 'reserve-number';
          const invoiceNumber = await businessRepository.reserveNextInvoiceNumber();
          unusedNumber = invoiceNumber;
          stage = 'load-business';
          const [profile, typeSelection] = await Promise.all([
            businessRepository.getProfile(),
            businessRepository.getInvoiceTypeSelection(),
          ]);
          stage = 'insert';
          let created: Invoice;
          try {
            // Freeze what the invoice shows, so later edits to the business can't change it (see `partySnapshot.ts`).
            created = await invoiceRepository.create(invoiceNumber, {
              ...input,
              currency: input.currency ?? profile?.currency ?? null,
              businessSnapshot: profile ? toBusinessSnapshot(profile) : null,
              customFieldKeys: input.invoiceTypeId === 'custom' ? resolveCustomFieldKeys(typeSelection) : null,
            });
          } catch (error) {
            // The insert is one transaction, but reading it back is a separate step. If the row did commit,
            // report the save as done; otherwise the user's retry would issue the same invoice twice.
            const committed = await findCommittedInvoice(invoiceRepository, invoiceNumber);
            if (!committed) {
              throw error;
            }
            logInvoiceSaveFailure('insert', error);
            created = committed;
          }
          unusedNumber = null;
          try {
            await creationGate?.recordCreated();
          } catch {
            // The invoice is saved; a failed counter bump must never fail the save.
          }
          await get().load();
          try {
            onCreated?.();
          } catch {
            // A stale "next invoice" preview must never fail a save.
          }
          return created;
        } catch (error) {
          if (!isExpectedSaveOutcome(error)) {
            logInvoiceSaveFailure(stage, error);
          }
          if (unusedNumber) {
            // The invoice was never saved: release its number so the retry gets INV-01, not INV-02 (M-01).
            await businessRepository.releaseInvoiceNumber(unusedNumber).catch(() => false);
          }
          throw error;
        }
      };
      const result = createQueue.then(run, run);
      createQueue = result.catch(() => undefined);
      return result;
    },

    update: async (id, input) => {
      assertBusinessWritable();
      try {
        const existing = await invoiceRepository.getById(id);
        if (existing) {
          assertInvoiceWithinLimits(input.items, existing.invoiceTypeId);
          // The total can't drop below what's already been paid (M-15): that would leave a negative balance.
          const amountPaid = await paymentTotalsRepository.getTotalPaid(id);
          if (amountPaid > 0 && calculateInvoiceTotals(input.items.map((line) => toLineCalcInput(line)), existing.invoiceTypeId).grandTotal < amountPaid) {
            throw new InvoiceTotalBelowPaidError(amountPaid);
          }
        }
        const updated = await invoiceRepository.update(id, input);
        await get().load();
        return updated;
      } catch (error) {
        if (!isExpectedSaveOutcome(error)) {
          logInvoiceSaveFailure('update', error);
        }
        throw error;
      }
    },

    cancel: async (id) => {
      assertBusinessWritable();
      await invoiceRepository.cancel(id);
      await get().load();
    },

    remove: async (id) => {
      assertBusinessWritable();
      // Deleting would cascade-delete its payments (M-10): refuse, and let the user cancel it instead.
      if ((await paymentTotalsRepository.getTotalPaid(id)) > 0) {
        throw new InvoiceHasPaymentsError();
      }
      await invoiceRepository.delete(id);
      await get().load();
    },
  }));
}

/**
 * App-wide singleton store, wired to the real (SQLite) repositories and the
 * real subscription gate (resolved lazily so importing this module never
 * touches RevenueCat or SQLite).
 */
export const useInvoiceStore = createInvoiceStore(
  undefined,
  undefined,
  undefined,
  {
    assertCanCreate: () => getEntitlementService().assertCanCreate(),
    recordCreated: () => getEntitlementService().recordCreated(),
  },
  // M-02: the Business profile and Invoice Settings forms preview the next number from these stores; reload any
  // that's been loaded so the preview (and nothing else) reflects the number just used.
  () => {
    for (const store of [useInvoiceSettingsStore, useBusinessProfileStore]) {
      if (store.getState().status === 'ready') {
        void store.getState().load();
      }
    }
  },
);

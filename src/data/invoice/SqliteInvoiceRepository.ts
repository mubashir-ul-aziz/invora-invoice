import { and, asc, count, eq, gte, inArray, isNull, lt } from 'drizzle-orm';

import { calculateLineTotal, toLineCalcInput } from '@/domain/invoice/calculations';
import { InvoiceCancelledError } from '@/domain/invoice/errors';
import { invoiceMatchesFilter, sortInvoices } from '@/domain/invoice/filtering';
import { assertLinesMatchPricingMethod } from '@/domain/invoice/integrity';
import {
  EMPTY_INVOICE_FILTER,
  type Invoice,
  type InvoiceFilter,
  type InvoiceInput,
  type InvoiceItemInput,
  type InvoiceItemSnapshot,
  type InvoiceUpdateInput,
  normalizeMeasurementMode,
  normalizePriceMode,
} from '@/domain/invoice/types';
import {
  parseBusinessSnapshot,
  parseCustomerSnapshot,
  parseFrozenFieldKeys,
  serializeSnapshot,
} from '@/domain/invoice/partySnapshot';
import { normalizeLegacyInvoiceTypeId, type InvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import { parsePaymentMethodsSnapshot, serializePaymentMethodsSnapshot } from '@/domain/paymentMethod/snapshot';
import { generateLocalId } from '@/lib/id';

import { getDatabase, getDrizzle } from '../db/client';
import { invoice, invoiceItem } from '../db/schema';
import type { InvoiceRepository } from './InvoiceRepository';

/** The transaction handle `db.transaction()`'s callback receives, extracted from `getDrizzle()`'s own type rather than re-declared (and risking drift). */
type Tx = Parameters<Parameters<ReturnType<typeof getDrizzle>['transaction']>[0]>[0];

function toLineSnapshot(row: typeof invoiceItem.$inferSelect): InvoiceItemSnapshot {
  const priceMode = normalizePriceMode(row.priceMode);
  return {
    id: row.id,
    itemId: row.itemId,
    pricingMethodId: row.pricingMethod ? normalizeLegacyInvoiceTypeId(row.pricingMethod) : undefined,
    itemName: row.itemName,
    description: row.description,
    sku: row.sku,
    quantity: row.quantity,
    unit: row.unit,
    weight: row.weight,
    weightUnit: row.weightUnit,
    length: row.length,
    width: row.width,
    height: row.height,
    lengthUnit: row.lengthUnit,
    timeUnit: row.timeUnit,
    measurementMode: normalizeMeasurementMode(row.measurementMode),
    totalMeasurement: row.totalMeasurement,
    priceMode,
    unitPrice: row.unitPrice,
    // A Total Item Price is stored as the line's subtotal — see `invoiceItem.priceMode`.
    totalPrice: priceMode === 'total' ? row.subtotal : null,
    discountPercent: row.discountPercent,
    taxPercent: row.taxPercent,
    subtotal: row.subtotal,
    discountAmount: row.discountAmount,
    taxAmount: row.taxAmount,
    lineTotal: row.lineTotal,
  };
}

function toInvoice(row: typeof invoice.$inferSelect, lines: InvoiceItemSnapshot[]): Invoice {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    customerId: row.customerId,
    customerName: row.customerName,
    invoiceTypeId: normalizeLegacyInvoiceTypeId(row.invoiceType),
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    notes: row.notes,
    terms: row.terms,
    currency: row.currency,
    businessSnapshot: parseBusinessSnapshot(row.businessSnapshot),
    customerSnapshot: parseCustomerSnapshot(row.customerSnapshot),
    customFieldKeys: parseFrozenFieldKeys(row.customFieldKeys),
    paymentMethods: parsePaymentMethodsSnapshot(row.paymentMethodsSnapshot),
    cancelledAt: row.cancelledAt != null ? new Date(row.cancelledAt).toISOString() : null,
    items: lines,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

/**
 * Real implementation of `InvoiceRepository` against the `invoice` /
 * `invoice_item` tables (`db/schema.ts`). No Jest coverage — Jest can't
 * drive the native SQLite module without a device, same as every other
 * Sqlite* repository in this codebase; the search/filter semantics it
 * implements are unit-tested once, in plain TypeScript, via
 * `domain/invoice/filtering.ts`, which `InMemoryInvoiceRepository` also runs
 * directly, and the line-total math via `domain/invoice/calculations.ts`,
 * shared by both implementations so the numbers can never diverge.
 */
export class SqliteInvoiceRepository implements InvoiceRepository {
  async list(filter: InvoiceFilter = EMPTY_INVOICE_FILTER): Promise<Invoice[]> {
    await getDatabase();
    const db = getDrizzle();

    const invoiceRows = await db.select().from(invoice);
    if (invoiceRows.length === 0) {
      return [];
    }

    const lineRows = await db
      .select()
      .from(invoiceItem)
      .where(inArray(invoiceItem.invoiceId, invoiceRows.map((row) => row.id)))
      .orderBy(asc(invoiceItem.sortOrder));

    const linesByInvoiceId = groupLinesByInvoiceId(lineRows);
    const invoices = invoiceRows.map((row) => toInvoice(row, linesByInvoiceId[row.id] ?? []));

    // Status depends on payment totals this repository has no knowledge of
    // (see the interface doc comment) — `invoiceStore` re-applies the status
    // half of the filter once it has real amounts paid.
    const matching = invoices.filter((inv) => invoiceMatchesFilter(inv, 0, { ...filter, status: 'all' }));
    return sortInvoices(matching);
  }

  async getById(id: string): Promise<Invoice | null> {
    await getDatabase();
    const db = getDrizzle();

    const rows = await db.select().from(invoice).where(eq(invoice.id, id));
    const row = rows[0];
    if (!row) {
      return null;
    }

    const lineRows = await db
      .select()
      .from(invoiceItem)
      .where(eq(invoiceItem.invoiceId, id))
      .orderBy(asc(invoiceItem.sortOrder));

    return toInvoice(row, lineRows.map(toLineSnapshot));
  }

  /**
   * Header + line rows are written in one `db.transaction()` (same
   * synchronous, `.run()`-based pattern as `SqliteBackupRepository.restoreAll()`
   * — see its doc comment for why the callback must stay sync). Without this,
   * an app kill/crash/storage-full error between the header insert and the
   * line inserts would leave a permanently orphaned invoice with zero items —
   * exactly the "recovery from interrupted writes" failure mode Phase 13
   * audits for. Wrapped, a write either lands whole or not at all.
   */
  async create(invoiceNumber: string, input: InvoiceInput): Promise<Invoice> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    const id = generateLocalId('inv_');

    db.transaction((tx) => {
      tx.insert(invoice)
        .values({
          id,
          invoiceNumber,
          customerId: input.customerId,
          customerName: input.customerName,
          invoiceType: input.invoiceTypeId,
          issueDate: input.issueDate,
          dueDate: input.dueDate,
          notes: input.notes,
          terms: input.terms,
          currency: input.currency ?? null,
          businessSnapshot: serializeSnapshot(input.businessSnapshot),
          customerSnapshot: serializeSnapshot(input.customerSnapshot),
          customFieldKeys: input.customFieldKeys ? JSON.stringify(input.customFieldKeys) : null,
          // Always set on a new invoice: `[]` when none were chosen, so it never reads as a pre-feature (legacy) one.
          paymentMethodsSnapshot: serializePaymentMethodsSnapshot(input.paymentMethods ?? []),
          createdAt: now,
          updatedAt: now,
        })
        .run();

      insertLineRows(tx, id, input.items, input.invoiceTypeId);
    });

    const created = await this.getById(id);
    if (!created) {
      throw new Error('Failed to read back the invoice after creating it.');
    }
    return created;
  }

  /**
   * Same atomicity concern as `create()`, sharper here: the line-item
   * replace-wholesale strategy first deletes every existing line, then
   * reinserts the new set. Split across separate statements, an interruption
   * between the delete and the reinsert would silently wipe an existing
   * invoice's items for good. One `db.transaction()` makes that impossible —
   * either the whole update lands, or the invoice is left exactly as it was.
   */
  async update(id: string, input: InvoiceUpdateInput): Promise<Invoice> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();

    // The pricing method is fixed at creation (see `Invoice.invoiceTypeId`'s
    // doc comment) and absent from `InvoiceUpdateInput` — read it back from
    // the invoice's own row rather than trust a caller to supply it, so
    // every line reinserted below is guarded against the *actual* stored
    // method, not a possibly-stale one threaded through the UI.
    const existingRows = await db
      .select({ invoiceType: invoice.invoiceType, cancelledAt: invoice.cancelledAt })
      .from(invoice)
      .where(eq(invoice.id, id));
    const existing = existingRows[0];
    if (!existing) {
      throw new Error(`Invoice not found: ${id}`);
    }
    if (existing.cancelledAt != null) {
      // A cancelled invoice is kept exactly as issued.
      throw new InvoiceCancelledError();
    }
    const invoiceTypeId = normalizeLegacyInvoiceTypeId(existing.invoiceType);

    db.transaction((tx) => {
      tx.update(invoice)
        .set({
          issueDate: input.issueDate,
          dueDate: input.dueDate,
          notes: input.notes,
          terms: input.terms,
          // Left out = the frozen payment methods stay exactly as issued.
          ...(input.paymentMethods != null
            ? { paymentMethodsSnapshot: serializePaymentMethodsSnapshot(input.paymentMethods) }
            : {}),
          updatedAt: now,
        })
        .where(eq(invoice.id, id))
        .run();

      // Replace the line-item set wholesale — simpler and less error-prone
      // than diffing for the line counts a small business invoice realistically has.
      tx.delete(invoiceItem).where(eq(invoiceItem.invoiceId, id)).run();
      insertLineRows(tx, id, input.items, invoiceTypeId);
    });

    const updated = await this.getById(id);
    if (!updated) {
      throw new Error(`Invoice not found after update: ${id}`);
    }
    return updated;
  }

  async cancel(id: string): Promise<Invoice> {
    await getDatabase();
    const db = getDrizzle();
    const now = Date.now();
    // Only stamps an active invoice, so a repeat cancel keeps the original time.
    await db
      .update(invoice)
      .set({ cancelledAt: now, updatedAt: now })
      .where(and(eq(invoice.id, id), isNull(invoice.cancelledAt)));
    const cancelled = await this.getById(id);
    if (!cancelled) {
      throw new Error(`Invoice not found: ${id}`);
    }
    return cancelled;
  }

  async delete(id: string): Promise<void> {
    await getDatabase();
    const db = getDrizzle();
    // `invoice_item` rows cascade-delete via the FK's `onDelete: 'cascade'`.
    await db.delete(invoice).where(eq(invoice.id, id));
  }

  async countCreatedBetween(startMs: number, endMs: number): Promise<number> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db
      .select({ total: count() })
      .from(invoice)
      .where(and(gte(invoice.createdAt, startMs), lt(invoice.createdAt, endMs)));
    return rows[0]?.total ?? 0;
  }
}

/**
 * Shared by `create()`/`update()`, both of which call this from inside their
 * own `db.transaction()` callback — so this takes the transaction handle
 * (`tx`), not the top-level `db`, and stays a plain sync function using
 * `.run()` throughout (see the `create()` doc comment on why that matters).
 */
function insertLineRows(tx: Tx, invoiceId: string, lines: InvoiceItemInput[], invoiceTypeId: InvoiceTypeId): void {
  if (lines.length === 0) {
    return;
  }
  // Backend-authority guard (§21-23 of the brief): reject the whole write
  // rather than silently accept a line whose method doesn't match this
  // invoice's — see `assertLinesMatchPricingMethod`'s doc comment.
  assertLinesMatchPricingMethod(invoiceTypeId, lines);
  tx.insert(invoiceItem)
    .values(
      lines.map((line, index) => {
        const calc = calculateLineTotal(toLineCalcInput(line), invoiceTypeId);
        const priceMode = normalizePriceMode(line.priceMode);
        const measurementMode = normalizeMeasurementMode(line.measurementMode);
        return {
          id: generateLocalId('line_'),
          invoiceId,
          itemId: line.itemId,
          pricingMethod: invoiceTypeId,
          sortOrder: index,
          itemName: line.itemName,
          description: line.description,
          sku: line.sku,
          quantity: line.quantity,
          unit: line.unit,
          weight: line.weight,
          weightUnit: line.weightUnit,
          length: line.length,
          width: line.width,
          height: line.height,
          lengthUnit: line.lengthUnit,
          timeUnit: line.timeUnit,
          measurementMode,
          // A direct total only means something in Enter Total mode — never persist a stale one.
          totalMeasurement: measurementMode === 'total' ? (line.totalMeasurement ?? null) : null,
          priceMode,
          // A total-priced line has no unit price — never persist a stale one.
          unitPrice: priceMode === 'total' ? 0 : line.unitPrice,
          discountPercent: line.discountPercent,
          taxPercent: line.taxPercent,
          subtotal: calc.subtotal,
          discountAmount: calc.discountAmount,
          taxAmount: calc.taxAmount,
          lineTotal: calc.lineTotal,
        };
      }),
    )
    .run();
}

function groupLinesByInvoiceId(
  rows: (typeof invoiceItem.$inferSelect)[],
): Record<string, InvoiceItemSnapshot[]> {
  const grouped: Record<string, InvoiceItemSnapshot[]> = {};
  for (const row of rows) {
    (grouped[row.invoiceId] ??= []).push(toLineSnapshot(row));
  }
  return grouped;
}

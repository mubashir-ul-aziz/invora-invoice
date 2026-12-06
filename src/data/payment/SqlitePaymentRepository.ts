import { and, desc, eq, like, ne, or, sql } from 'drizzle-orm';

import { InvoiceCancelledError } from '@/domain/invoice/errors';
import { remainingBalance } from '@/domain/payment/calculations';
import { PaymentExceedsBalanceError } from '@/domain/payment/errors';
import { sortPayments } from '@/domain/payment/filtering';
import {
  EMPTY_PAYMENT_FILTER,
  type Payment,
  type PaymentFilter,
  type PaymentInput,
  type PaymentMethod,
  type PaymentUpdateInput,
} from '@/domain/payment/types';
import { generateLocalId } from '@/lib/id';

import { getDatabase, getDrizzle } from '../db/client';
import { invoice, invoiceItem, payment } from '../db/schema';
import type { PaymentRepository } from './PaymentRepository';

function toPayment(row: typeof payment.$inferSelect, currency: string | null = null): Payment {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    invoiceNumber: row.invoiceNumber,
    customerId: row.customerId,
    customerName: row.customerName,
    amount: row.amount,
    paymentDate: row.paymentDate,
    method: row.method as PaymentMethod,
    reference: row.reference,
    notes: row.notes,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    currency,
  };
}

/** Each payment row joined to its invoice's currency (C-01: a payment is shown in its invoice's currency). */
const PAYMENT_WITH_CURRENCY = { row: payment, currency: invoice.currency };

/**
 * Real implementation of `PaymentRepository` against the `payment` table
 * (`db/schema.ts`). No Jest coverage — Jest can't drive the native SQLite
 * module without a device, same as every other Sqlite* repository in this
 * codebase; the search/filter semantics it implements are unit-tested once,
 * in plain TypeScript, via `domain/payment/filtering.ts`, which
 * `InMemoryPaymentRepository` also runs directly.
 */
export class SqlitePaymentRepository implements PaymentRepository {
  async list(filter: PaymentFilter = EMPTY_PAYMENT_FILTER): Promise<Payment[]> {
    await getDatabase();
    const db = getDrizzle();

    const conditions = [];
    if (filter.customerId) {
      conditions.push(eq(payment.customerId, filter.customerId));
    }
    if (filter.invoiceId) {
      conditions.push(eq(payment.invoiceId, filter.invoiceId));
    }
    if (filter.method !== 'all') {
      conditions.push(eq(payment.method, filter.method));
    }
    const query = filter.searchText.trim();
    if (query) {
      const pattern = `%${query}%`;
      conditions.push(
        or(like(payment.invoiceNumber, pattern), like(payment.customerName, pattern), like(payment.reference, pattern)),
      );
    }

    const rows = await db
      .select(PAYMENT_WITH_CURRENCY)
      .from(payment)
      .leftJoin(invoice, eq(invoice.id, payment.invoiceId))
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(payment.paymentDate));

    return sortPayments(rows.map((r) => toPayment(r.row, r.currency)));
  }

  async listByInvoice(invoiceId: string): Promise<Payment[]> {
    return this.list({ ...EMPTY_PAYMENT_FILTER, invoiceId });
  }

  async getById(id: string): Promise<Payment | null> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db
      .select(PAYMENT_WITH_CURRENCY)
      .from(payment)
      .leftJoin(invoice, eq(invoice.id, payment.invoiceId))
      .where(eq(payment.id, id));
    const row = rows[0];
    return row ? toPayment(row.row, row.currency) : null;
  }

  async create(input: PaymentInput): Promise<Payment> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    const values = {
      id: generateLocalId('pay_'),
      invoiceId: input.invoiceId,
      invoiceNumber: input.invoiceNumber,
      customerId: input.customerId,
      customerName: input.customerName,
      amount: input.amount,
      paymentDate: input.paymentDate,
      method: input.method,
      reference: input.reference,
      notes: input.notes,
      createdAt: now,
      updatedAt: now,
    };
    // One statement both checks and writes (BUG-16): the row is inserted only
    // if the invoice's payments plus this one stay within its grand total, so
    // a stale screen — or two at once — can never record an overpayment.
    const inserted = await db.all(sql`
      INSERT INTO payment (id, invoice_id, invoice_number, customer_id, customer_name, amount, payment_date, method, reference, notes, created_at, updated_at)
      SELECT ${values.id}, ${values.invoiceId}, ${values.invoiceNumber}, ${values.customerId}, ${values.customerName},
             ${values.amount}, ${values.paymentDate}, ${values.method}, ${values.reference}, ${values.notes}, ${now}, ${now}
      WHERE ROUND((SELECT COALESCE(SUM(amount), 0) FROM payment WHERE invoice_id = ${values.invoiceId}) + ${values.amount}, 2)
         <= ROUND((SELECT COALESCE(SUM(line_total), 0) FROM invoice_item WHERE invoice_id = ${values.invoiceId}), 2)
        AND NOT EXISTS (SELECT 1 FROM invoice WHERE id = ${values.invoiceId} AND cancelled_at IS NOT NULL)
      RETURNING id`);
    if (inserted.length === 0) {
      if (await this.isInvoiceCancelled(values.invoiceId)) {
        throw new InvoiceCancelledError('This invoice is cancelled, so no new payments can be recorded on it.');
      }
      throw new PaymentExceedsBalanceError(await this.availableFor(values.invoiceId));
    }

    const created = await this.getById(values.id);
    if (!created) {
      throw new Error('Failed to read back the payment after creating it.');
    }
    return created;
  }

  async update(id: string, input: PaymentUpdateInput): Promise<Payment> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    // Same single-statement guard as `create` (BUG-16): the edited amount
    // replaces this payment's own contribution, so it's checked against the
    // invoice total minus every *other* payment.
    const changed = await db.all(sql`
      UPDATE payment
         SET amount = ${input.amount}, payment_date = ${input.paymentDate}, method = ${input.method},
             reference = ${input.reference}, notes = ${input.notes}, updated_at = ${now}
       WHERE id = ${id}
         AND ROUND((SELECT COALESCE(SUM(other.amount), 0) FROM payment AS other
                     WHERE other.invoice_id = payment.invoice_id AND other.id <> ${id}) + ${input.amount}, 2)
             <= ROUND((SELECT COALESCE(SUM(line_total), 0) FROM invoice_item WHERE invoice_id = payment.invoice_id), 2)
      RETURNING id`);
    if (changed.length === 0) {
      const existing = await this.getById(id);
      if (existing) {
        throw new PaymentExceedsBalanceError(await this.availableFor(existing.invoiceId, id));
      }
    }

    const updated = await this.getById(id);
    if (!updated) {
      throw new Error(`Payment not found after update: ${id}`);
    }
    return updated;
  }

  private async isInvoiceCancelled(invoiceId: string): Promise<boolean> {
    const db = getDrizzle();
    const [row] = await db.select({ cancelledAt: invoice.cancelledAt }).from(invoice).where(eq(invoice.id, invoiceId));
    return row?.cancelledAt != null;
  }

  /** Most a payment on this invoice can be: grand total minus the other payments, floored at 0 (the same `remainingBalance` rule the UI uses). */
  private async availableFor(invoiceId: string, excludePaymentId?: string): Promise<number> {
    const db = getDrizzle();
    const [totals] = await db
      .select({ total: sql<number>`coalesce(sum(${invoiceItem.lineTotal}), 0)` })
      .from(invoiceItem)
      .where(eq(invoiceItem.invoiceId, invoiceId));
    const [paid] = await db
      .select({ paid: sql<number>`coalesce(sum(${payment.amount}), 0)` })
      .from(payment)
      .where(
        excludePaymentId
          ? and(eq(payment.invoiceId, invoiceId), ne(payment.id, excludePaymentId))
          : eq(payment.invoiceId, invoiceId),
      );
    return remainingBalance(Number(totals?.total ?? 0), Number(paid?.paid ?? 0));
  }

  async delete(id: string): Promise<void> {
    await getDatabase();
    const db = getDrizzle();
    await db.delete(payment).where(eq(payment.id, id));
  }
}

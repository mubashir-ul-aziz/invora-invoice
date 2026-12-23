import { asc, eq } from 'drizzle-orm';

import {
  isActiveLimitReached,
  normalizePaymentMethodType,
  withoutHiddenActive,
  type PaymentMethod,
  type PaymentMethodInput,
} from '@/domain/paymentMethod/types';
import { generateLocalId } from '@/lib/id';

import { getDatabase, getDrizzle } from '../db/client';
import { business, paymentMethod } from '../db/schema';
import { ActivePaymentMethodLimitError, BusinessNotSetUpError, type PaymentMethodRepository } from './PaymentMethodRepository';

/** The app supports exactly one on-device business profile (same id as `SqliteBusinessRepository`). */
const BUSINESS_ID = 'default';

function toDomain(row: typeof paymentMethod.$inferSelect): PaymentMethod {
  // Older versions could save a hidden method as active; it reads as not active.
  return withoutHiddenActive({
    id: row.id,
    type: normalizePaymentMethodType(row.type),
    providerName: row.providerName,
    accountHolder: row.accountHolder,
    accountId: row.accountId,
    extraDetails: row.extraDetails,
    paymentLink: row.paymentLink,
    instructions: row.instructions,
    showOnInvoice: row.showOnInvoice === 1,
    isDefault: row.isDefault === 1,
    sortOrder: row.sortOrder,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  });
}

function toColumns(input: PaymentMethodInput) {
  return {
    type: input.type,
    providerName: input.providerName,
    accountHolder: input.accountHolder,
    accountId: input.accountId,
    extraDetails: input.extraDetails,
    paymentLink: input.paymentLink,
    instructions: input.instructions,
    showOnInvoice: input.showOnInvoice ? 1 : 0,
    isDefault: input.isDefault ? 1 : 0,
  };
}

/**
 * Real implementation against `payment_method`. A reorder rewrites every `sort_order`, so it runs in one
 * `db.transaction()` with a synchronous callback, the same pattern as `SqliteBusinessCardRepository.saveCard()`, and an
 * interrupted write never leaves a half-saved order. The result is awaited so the read-back also sees the writes on
 * async drivers (the Jest SQLite proxy).
 */
export class SqlitePaymentMethodRepository implements PaymentMethodRepository {
  async list(): Promise<PaymentMethod[]> {
    await getDatabase();
    const rows = await getDrizzle()
      .select()
      .from(paymentMethod)
      .where(eq(paymentMethod.businessId, BUSINESS_ID))
      .orderBy(asc(paymentMethod.sortOrder), asc(paymentMethod.createdAt));
    return rows.map(toDomain);
  }

  async create(rawInput: PaymentMethodInput): Promise<PaymentMethod> {
    const input = withoutHiddenActive(rawInput);
    await getDatabase();
    const db = getDrizzle();

    const owner = await db.select({ id: business.id }).from(business).where(eq(business.id, BUSINESS_ID));
    if (!owner[0]) {
      throw new BusinessNotSetUpError();
    }
    const existing = await this.list();
    if (input.isDefault && isActiveLimitReached(existing, null)) {
      throw new ActivePaymentMethodLimitError();
    }
    const nextOrder = existing.reduce((max, row) => Math.max(max, row.sortOrder + 1), 0);

    const id = generateLocalId('pm_');
    const now = Date.now();
    await db
      .insert(paymentMethod)
      .values({ id, businessId: BUSINESS_ID, ...toColumns(input), sortOrder: nextOrder, createdAt: now, updatedAt: now });
    return this.read(id);
  }

  async update(id: string, rawInput: PaymentMethodInput): Promise<PaymentMethod> {
    const input = withoutHiddenActive(rawInput);
    if (input.isDefault && isActiveLimitReached(await this.list(), id)) {
      throw new ActivePaymentMethodLimitError();
    }
    await getDatabase();
    await getDrizzle()
      .update(paymentMethod)
      .set({ ...toColumns(input), updatedAt: Date.now() })
      .where(eq(paymentMethod.id, id));
    return this.read(id);
  }

  async delete(id: string): Promise<void> {
    await getDatabase();
    await getDrizzle().delete(paymentMethod).where(eq(paymentMethod.id, id));
  }

  async reorder(orderedIds: string[]): Promise<PaymentMethod[]> {
    await getDatabase();
    const db = getDrizzle();
    const now = Date.now();
    await db.transaction((tx) => {
      orderedIds.forEach((methodId, index) => {
        tx.update(paymentMethod).set({ sortOrder: index, updatedAt: now }).where(eq(paymentMethod.id, methodId)).run();
      });
    });
    return this.list();
  }

  private async read(id: string): Promise<PaymentMethod> {
    const rows = await getDrizzle().select().from(paymentMethod).where(eq(paymentMethod.id, id));
    if (!rows[0]) {
      throw new Error(`Payment method not found: ${id}`);
    }
    return toDomain(rows[0]);
  }
}

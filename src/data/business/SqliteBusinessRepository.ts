import { isPdfPageSize } from '@/domain/pdf/pageSize';
import { and, eq, sql } from 'drizzle-orm';

import {
  formatNextInvoiceNumber,
  type BusinessProfile,
  type BusinessProfileInput,
  type InvoiceSettings,
  type InvoiceSettingsInput,
  type InvoiceTemplate,
  type InvoiceType,
} from '@/domain/business/types';
import {
  normalizeCustomFieldKeys,
  type FieldKey,
  type InvoiceTypeSelection,
  type InvoiceTypeSelectionInput,
} from '@/domain/invoiceType/types';
import { isFieldKey } from '@/domain/invoiceType/fieldCatalog';
import { normalizeLegacyInvoiceTypeId } from '@/domain/invoiceType/invoiceTypeRegistry';
import {
  addCustomUnitToList,
  baseUnitOptionsFor,
  parseCustomUnitsMap,
  type CustomUnitsMap,
  type UnitFieldKind,
} from '@/domain/invoiceType/customUnits';
import { generateBusinessCode, generateLocalId } from '@/lib/id';

import { getDatabase, getDrizzle } from '../db/client';
import { business, invoice } from '../db/schema';
import type { BusinessRepository } from './BusinessRepository';

/** Same single on-device business row `SqliteBusinessCardRepository` uses. */
const BUSINESS_ID = 'default';

/**
 * The value to write to `business_code` on an UPDATE: the stored code when there is one, otherwise `code`.
 * A business code is assigned once and never changes (older invoice numbers such as `INV-483920-3` contain it), so
 * no write may replace it, including one racing a lazy backfill. Same `coalesce` rule as `reserveNextInvoiceNumber`.
 */
function fillBusinessCodeOnly(code: string) {
  return sql<string>`coalesce(nullif(${business.businessCode}, ''), ${code})`;
}

/**
 * `row.businessCode` must already be resolved (non-null) by the caller —
 * either a freshly-generated code for a brand-new row, the existing row's
 * stored code, or a lazily-backfilled one via `ensureBusinessCode()` below —
 * never generated inside this pure mapping function.
 */
function toProfile(row: typeof business.$inferSelect): BusinessProfile {
  return {
    id: row.id,
    businessName: row.name,
    logoUri: row.logoUri,
    address: row.address,
    phone: row.phone,
    email: row.email,
    website: row.website,
    currency: row.currency,
    taxId: row.taxId,
    bankAccountNumber: row.bankAccountNumber ?? null,
    signatureUri: row.signatureUri ?? null,
    stampUri: row.stampUri ?? null,
    signatoryName: row.signatoryName ?? null,
    signatoryTitle: row.signatoryTitle ?? null,
    businessCode: row.businessCode ?? '',
    invoicePrefix: row.invoicePrefix,
    nextInvoiceNumber: row.nextInvoiceNumber,
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

/** Pre-Phase-9 installs may have persisted the old `'minimal'` template id — normalize it to `'compact'` rather than requiring a migration. */
function toInvoiceTemplate(raw: string): InvoiceTemplate {
  return raw === 'minimal' ? 'compact' : (raw as InvoiceTemplate);
}

/** Same "caller must resolve `businessCode` first" rule as `toProfile()` above. */
function toSettings(row: typeof business.$inferSelect): InvoiceSettings {
  return {
    businessCode: row.businessCode ?? '',
    invoicePrefix: row.invoicePrefix,
    nextInvoiceNumber: row.nextInvoiceNumber,
    currency: row.currency,
    defaultTaxRate: row.defaultTaxRate,
    defaultPaymentTermsDays: row.defaultPaymentTermsDays,
    defaultInvoiceTemplate: toInvoiceTemplate(row.defaultInvoiceTemplate),
    pdfPageSize: isPdfPageSize(row.pdfPageSize) ? row.pdfPageSize : null,
    invoiceType: normalizeLegacyInvoiceTypeId(row.invoiceType) as InvoiceType,
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

/** Parses the `custom_invoice_fields` JSON column, tolerating null/malformed/legacy values. */
function parseCustomFieldKeys(raw: string | null): FieldKey[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((value): value is FieldKey => typeof value === 'string' && isFieldKey(value));
  } catch {
    return [];
  }
}

function toSelection(row: typeof business.$inferSelect): InvoiceTypeSelection {
  return {
    invoiceTypeId: normalizeLegacyInvoiceTypeId(row.invoiceType),
    customFieldKeys: parseCustomFieldKeys(row.customInvoiceFields),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function toCustomUnits(row: { customUnits: string | null } | undefined): CustomUnitsMap {
  return parseCustomUnitsMap(row?.customUnits ?? null);
}

/**
 * Reads/writes the same `business` row `SqliteBusinessCardRepository`
 * (Phase 1) uses. Every write here goes through Drizzle's `.set(values)` /
 * `.insert(values)` with only the columns this feature owns, so saving a
 * business profile never touches invoice-settings-only columns (and vice
 * versa) or the Digital Business Card's social links / owner name — no data
 * loss across the three feature slices sharing this one row.
 */
export class SqliteBusinessRepository implements BusinessRepository {
  /**
   * Returns `row.businessCode` as-is if it's already set, otherwise
   * generates one and persists it immediately — a lazy backfill for a row
   * that predates the `business_code` column (added via
   * `BUSINESS_COLUMN_UPGRADES`), so every read/write from this point on
   * always has a real code to work with.
   */
  private async ensureBusinessCode(row: { id: string; businessCode: string | null }): Promise<string> {
    if (row.businessCode) {
      return row.businessCode;
    }
    const db = getDrizzle();
    // Fill-only and read back in one statement: if another read backfilled it first, that code is kept and
    // returned, so two concurrent reads can never hand out two different codes.
    const [updated] = await db
      .update(business)
      .set({ businessCode: fillBusinessCodeOnly(generateBusinessCode()) })
      .where(eq(business.id, row.id))
      .returning({ businessCode: business.businessCode });
    if (!updated?.businessCode) {
      throw new Error('Could not assign a business code.');
    }
    return updated.businessCode;
  }

  async getProfile(): Promise<BusinessProfile | null> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db.select().from(business).where(eq(business.id, BUSINESS_ID));
    const row = rows[0];
    if (!row) {
      return null;
    }
    const businessCode = await this.ensureBusinessCode(row);
    return toProfile({ ...row, businessCode });
  }

  async saveProfile(input: BusinessProfileInput): Promise<BusinessProfile> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    const existing = await db
      .select({
        id: business.id,
        createdAt: business.createdAt,
        shareSlug: business.shareSlug,
        businessCode: business.businessCode,
      })
      .from(business)
      .where(eq(business.id, BUSINESS_ID));

    const shareSlug = existing[0]?.shareSlug ?? generateLocalId();
    const createdAt = existing[0]?.createdAt ?? now;
    const businessCode = existing[0]?.businessCode || generateBusinessCode();

    const values = {
      id: BUSINESS_ID,
      name: input.businessName,
      logoUri: input.logoUri,
      address: input.address,
      phone: input.phone,
      email: input.email,
      website: input.website,
      currency: input.currency,
      taxId: input.taxId,
      // Left out of the input = keep the stored value, so a caller that doesn't show it can't clear it.
      ...(input.bankAccountNumber !== undefined ? { bankAccountNumber: input.bankAccountNumber } : {}),
      ...(input.signatureUri !== undefined ? { signatureUri: input.signatureUri } : {}),
      ...(input.stampUri !== undefined ? { stampUri: input.stampUri } : {}),
      ...(input.signatoryName !== undefined ? { signatoryName: input.signatoryName } : {}),
      ...(input.signatoryTitle !== undefined ? { signatoryTitle: input.signatoryTitle } : {}),
      businessCode,
      invoicePrefix: input.invoicePrefix,
      shareSlug,
      createdAt,
      updatedAt: now,
    };

    if (existing[0]) {
      await db.update(business).set({ ...values, businessCode: fillBusinessCodeOnly(values.businessCode) }).where(eq(business.id, BUSINESS_ID));
    } else {
      await db.insert(business).values(values);
    }

    const saved = await this.getProfile();
    if (!saved) {
      throw new Error('Failed to read back the business profile after saving.');
    }
    return saved;
  }

  async getInvoiceSettings(): Promise<InvoiceSettings | null> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db.select().from(business).where(eq(business.id, BUSINESS_ID));
    const row = rows[0];
    if (!row) {
      return null;
    }
    const businessCode = await this.ensureBusinessCode(row);
    return toSettings({ ...row, businessCode });
  }

  async saveInvoiceSettings(input: InvoiceSettingsInput): Promise<InvoiceSettings> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    const existing = await db
      .select({
        id: business.id,
        name: business.name,
        createdAt: business.createdAt,
        shareSlug: business.shareSlug,
        businessCode: business.businessCode,
      })
      .from(business)
      .where(eq(business.id, BUSINESS_ID));

    const shareSlug = existing[0]?.shareSlug ?? generateLocalId();
    const createdAt = existing[0]?.createdAt ?? now;
    const name = existing[0]?.name ?? '';
    const businessCode = existing[0]?.businessCode || generateBusinessCode();

    const values = {
      id: BUSINESS_ID,
      name,
      businessCode,
      invoicePrefix: input.invoicePrefix,
      currency: input.currency,
      defaultTaxRate: input.defaultTaxRate,
      defaultPaymentTermsDays: input.defaultPaymentTermsDays,
      defaultInvoiceTemplate: input.defaultInvoiceTemplate,
      // Left out of the input = keep the stored choice (M-23), so screens that don't show it can't reset it.
      ...(input.pdfPageSize !== undefined ? { pdfPageSize: input.pdfPageSize } : {}),
      invoiceType: input.invoiceType,
      shareSlug,
      createdAt,
      updatedAt: now,
    };

    if (existing[0]) {
      await db.update(business).set({ ...values, businessCode: fillBusinessCodeOnly(values.businessCode) }).where(eq(business.id, BUSINESS_ID));
    } else {
      await db.insert(business).values(values);
    }

    const saved = await this.getInvoiceSettings();
    if (!saved) {
      throw new Error('Failed to read back the invoice settings after saving.');
    }
    return saved;
  }

  async getInvoiceTypeSelection(): Promise<InvoiceTypeSelection | null> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db.select().from(business).where(eq(business.id, BUSINESS_ID));
    const row = rows[0];
    return row ? toSelection(row) : null;
  }

  async saveInvoiceTypeSelection(input: InvoiceTypeSelectionInput): Promise<InvoiceTypeSelection> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    const existing = await db
      .select({
        id: business.id,
        name: business.name,
        createdAt: business.createdAt,
        shareSlug: business.shareSlug,
        businessCode: business.businessCode,
      })
      .from(business)
      .where(eq(business.id, BUSINESS_ID));

    const shareSlug = existing[0]?.shareSlug ?? generateLocalId();
    const createdAt = existing[0]?.createdAt ?? now;
    const name = existing[0]?.name ?? '';
    const businessCode = existing[0]?.businessCode || generateBusinessCode();

    const values = {
      id: BUSINESS_ID,
      name,
      businessCode,
      invoiceType: input.invoiceTypeId,
      // Kept whatever method is selected (M-05): picking a fixed method must not wipe the Custom field set.
      customInvoiceFields: input.customFieldKeys.length > 0 ? JSON.stringify(normalizeCustomFieldKeys(input.customFieldKeys)) : null,
      shareSlug,
      createdAt,
      updatedAt: now,
    };

    if (existing[0]) {
      await db.update(business).set({ ...values, businessCode: fillBusinessCodeOnly(values.businessCode) }).where(eq(business.id, BUSINESS_ID));
    } else {
      await db.insert(business).values(values);
    }

    const saved = await this.getInvoiceTypeSelection();
    if (!saved) {
      throw new Error('Failed to read back the invoice type selection after saving.');
    }
    return saved;
  }

  async getCustomUnits(): Promise<CustomUnitsMap> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db
      .select({ customUnits: business.customUnits })
      .from(business)
      .where(eq(business.id, BUSINESS_ID));
    return toCustomUnits(rows[0]);
  }

  async addCustomUnit(kind: UnitFieldKind, label: string): Promise<CustomUnitsMap> {
    await getDatabase();
    const db = getDrizzle();

    const now = Date.now();
    const existing = await db
      .select({
        id: business.id,
        name: business.name,
        createdAt: business.createdAt,
        shareSlug: business.shareSlug,
        businessCode: business.businessCode,
        customUnits: business.customUnits,
      })
      .from(business)
      .where(eq(business.id, BUSINESS_ID));

    const shareSlug = existing[0]?.shareSlug ?? generateLocalId();
    const createdAt = existing[0]?.createdAt ?? now;
    const name = existing[0]?.name ?? '';
    const businessCode = existing[0]?.businessCode || generateBusinessCode();

    const current = toCustomUnits(existing[0]);
    const updated: CustomUnitsMap = {
      ...current,
      [kind]: addCustomUnitToList(current[kind], label, baseUnitOptionsFor(kind)),
    };

    const values = {
      id: BUSINESS_ID,
      name,
      businessCode,
      customUnits: JSON.stringify(updated),
      shareSlug,
      createdAt,
      updatedAt: now,
    };

    if (existing[0]) {
      await db.update(business).set({ ...values, businessCode: fillBusinessCodeOnly(values.businessCode) }).where(eq(business.id, BUSINESS_ID));
    } else {
      await db.insert(business).values(values);
    }

    return updated;
  }

  /**
   * Atomic (BUG-13): the counter is advanced and read back in a single
   * `UPDATE … SET next_invoice_number = next_invoice_number + 1 … RETURNING`
   * statement, which SQLite executes as one unit — so concurrent callers can
   * never read the same value, unlike the previous select-then-write. The row
   * is first created if missing (`INSERT … ON CONFLICT DO NOTHING`, itself
   * race-free). A missing business code is filled the same way, once (it is
   * kept as an internal value but is no longer part of the invoice number).
   *
   * The number is `prefix + 2-digit-padded sequence` (`INV-01`). A number some
   * existing invoice already carries (e.g. an `INV-10` issued by an older app
   * version before the sequence restarted at 01) is skipped, so creating an
   * invoice never trips the `invoice_number` unique index.
   */
  async reserveNextInvoiceNumber(): Promise<string> {
    await getDatabase();
    const db = getDrizzle();
    for (;;) {
      const candidate = await this.reserveOneInvoiceNumber(db);
      const taken = await db
        .select({ id: invoice.id })
        .from(invoice)
        .where(eq(invoice.invoiceNumber, candidate))
        .limit(1);
      if (taken.length === 0) {
        return candidate;
      }
    }
  }

  async releaseInvoiceNumber(invoiceNumber: string): Promise<boolean> {
    await getDatabase();
    const db = getDrizzle();
    const [row] = await db
      .select({ invoicePrefix: business.invoicePrefix, nextInvoiceNumber: business.nextInvoiceNumber })
      .from(business)
      .where(eq(business.id, BUSINESS_ID));
    if (!row || row.nextInvoiceNumber <= 1) {
      return false;
    }
    if (formatNextInvoiceNumber(row.invoicePrefix, row.nextInvoiceNumber - 1) !== invoiceNumber) {
      return false;
    }
    const taken = await db
      .select({ id: invoice.id })
      .from(invoice)
      .where(eq(invoice.invoiceNumber, invoiceNumber))
      .limit(1);
    if (taken.length > 0) {
      return false;
    }
    // Conditional on the exact counter/prefix just read, so a reservation made in between is never undone.
    const released = await db
      .update(business)
      .set({ nextInvoiceNumber: row.nextInvoiceNumber - 1, updatedAt: Date.now() })
      .where(
        and(
          eq(business.id, BUSINESS_ID),
          eq(business.nextInvoiceNumber, row.nextInvoiceNumber),
          eq(business.invoicePrefix, row.invoicePrefix),
        ),
      )
      .returning({ id: business.id });
    return released.length > 0;
  }

  private async reserveOneInvoiceNumber(db: ReturnType<typeof getDrizzle>): Promise<string> {
    const now = Date.now();
    await db
      .insert(business)
      .values({
        id: BUSINESS_ID,
        name: '',
        businessCode: generateBusinessCode(),
        invoicePrefix: 'INV-',
        nextInvoiceNumber: 1,
        shareSlug: generateLocalId(),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: business.id });

    const [reserved] = await db
      .update(business)
      .set({
        nextInvoiceNumber: sql`${business.nextInvoiceNumber} + 1`,
        businessCode: fillBusinessCodeOnly(generateBusinessCode()),
        updatedAt: now,
      })
      .where(eq(business.id, BUSINESS_ID))
      .returning({
        nextInvoiceNumber: business.nextInvoiceNumber,
        invoicePrefix: business.invoicePrefix,
        businessCode: business.businessCode,
      });

    if (!reserved) {
      throw new Error('Could not reserve an invoice number.');
    }
    // RETURNING reports the post-update counter; the reserved number is the one before it.
    return formatNextInvoiceNumber(reserved.invoicePrefix, reserved.nextInvoiceNumber - 1);
  }
}

import type { FieldKey } from '@/domain/invoiceType/fieldCatalog';

/**
 * The seller and buyer details as they stood when an invoice was issued, so
 * its PDF never changes when the business profile or customer record is
 * edited later. Stored as JSON text on the `invoice` row. Nullable columns
 * keep every older row and backup valid.
 */
export interface InvoiceBusinessSnapshot {
  businessName: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  taxId: string | null;
  /** `null` = the business had no logo. Absent = unknown (e.g. from a backup, which holds no device paths), so the current logo is used. */
  logoUri?: string | null;
  /** Same rule as `logoUri`: `null` = the invoice was issued without one; absent = unknown, so the current one is used. */
  signatureUri?: string | null;
  stampUri?: string | null;
  signatoryName?: string | null;
  signatoryTitle?: string | null;
}

export interface InvoiceCustomerSnapshot {
  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
}

type Nullable = string | null | undefined;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): boolean {
  return value === null || value === undefined || typeof value === 'string';
}

function parseJson(raw: Nullable): unknown {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Optional snapshot fields: copied only when the source has them, so "unknown" (absent) never turns into "none" (null). */
const FROZEN_OPTIONAL_KEYS = ['logoUri', 'signatureUri', 'stampUri', 'signatoryName', 'signatoryTitle'] as const;

export function toBusinessSnapshot(source: {
  businessName: string;
  address: Nullable;
  phone: Nullable;
  email: Nullable;
  website: Nullable;
  taxId: Nullable;
  logoUri?: Nullable;
  signatureUri?: Nullable;
  stampUri?: Nullable;
  signatoryName?: Nullable;
  signatoryTitle?: Nullable;
}): InvoiceBusinessSnapshot {
  const snapshot: InvoiceBusinessSnapshot = {
    businessName: source.businessName,
    address: source.address ?? null,
    phone: source.phone ?? null,
    email: source.email ?? null,
    website: source.website ?? null,
    taxId: source.taxId ?? null,
  };
  for (const key of FROZEN_OPTIONAL_KEYS) {
    if (source[key] !== undefined) {
      snapshot[key] = source[key];
    }
  }
  return snapshot;
}

export function toCustomerSnapshot(source: {
  name: string;
  phone: Nullable;
  email: Nullable;
  website: Nullable;
  address: Nullable;
}): InvoiceCustomerSnapshot {
  return {
    name: source.name,
    phone: source.phone ?? null,
    email: source.email ?? null,
    website: source.website ?? null,
    address: source.address ?? null,
  };
}

/** Null for a missing or damaged value, so the PDF falls back to the current details instead of failing. */
export function parseBusinessSnapshot(raw: Nullable): InvoiceBusinessSnapshot | null {
  const value = parseJson(raw);
  if (!isObject(value) || typeof value.businessName !== 'string') {
    return null;
  }
  const fields = [value.address, value.phone, value.email, value.website, value.taxId, ...FROZEN_OPTIONAL_KEYS.map((key) => value[key])];
  return fields.every(isNullableString) ? (value as unknown as InvoiceBusinessSnapshot) : null;
}

/** Null for a missing or damaged value, so the PDF falls back to the current details instead of failing. */
export function parseCustomerSnapshot(raw: Nullable): InvoiceCustomerSnapshot | null {
  const value = parseJson(raw);
  if (!isObject(value) || typeof value.name !== 'string') {
    return null;
  }
  const fields = [value.phone, value.email, value.website, value.address];
  return fields.every(isNullableString) ? (value as unknown as InvoiceCustomerSnapshot) : null;
}

/** Null when absent or damaged, so the invoice uses the current custom-field selection. */
export function parseFrozenFieldKeys(raw: Nullable): FieldKey[] | null {
  const value = parseJson(raw);
  return Array.isArray(value) && value.every((key) => typeof key === 'string') ? (value as FieldKey[]) : null;
}

export function serializeSnapshot(value: object | null | undefined): string | null {
  return value ? JSON.stringify(value) : null;
}

import { serializeSnapshot, toBusinessSnapshot, toCustomerSnapshot } from '@/domain/invoice/partySnapshot';

/** The slice of the SQLite connection the backfill uses, so it can be tested without a device. */
export interface BackfillDatabase {
  getAllAsync<T>(sql: string, params: (string | null)[]): Promise<T[]>;
  runAsync(sql: string, params: (string | null)[]): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

interface PendingInvoice {
  id: string;
  customer_id: string;
  customer_name: string;
  invoice_type: string;
  business_snapshot: string | null;
  customer_snapshot: string | null;
  custom_field_keys: string | null;
}

interface BusinessRow {
  name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  tax_id: string | null;
  logo_uri: string | null;
  custom_invoice_fields: string | null;
}

interface CustomerRow {
  id: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  address: string | null;
}

/**
 * Freezes invoices saved before snapshots existed, using the details on file
 * right now. Their original details were never stored and can't be recovered,
 * but this stops them changing from here on. Only empty columns are written,
 * so it's safe to run on every launch, and no amount or line item is touched.
 */
export async function backfillInvoiceSnapshots(db: BackfillDatabase): Promise<void> {
  const pending = await db.getAllAsync<PendingInvoice>(
    `SELECT id, customer_id, customer_name, invoice_type, business_snapshot, customer_snapshot, custom_field_keys
     FROM invoice
     WHERE business_snapshot IS NULL OR customer_snapshot IS NULL
       OR (invoice_type = 'custom' AND custom_field_keys IS NULL)`,
    [],
  );
  if (pending.length === 0) {
    return;
  }

  const [business] = await db.getAllAsync<BusinessRow>(
    'SELECT name, address, phone, email, website, tax_id, logo_uri, custom_invoice_fields FROM business LIMIT 1',
    [],
  );
  const customers = await db.getAllAsync<CustomerRow>('SELECT id, phone, email, website, address FROM customer', []);
  const customersById = new Map(customers.map((row) => [row.id, row]));
  const businessJson = business
    ? serializeSnapshot(
        toBusinessSnapshot({
          businessName: business.name,
          address: business.address,
          phone: business.phone,
          email: business.email,
          website: business.website,
          taxId: business.tax_id,
          logoUri: business.logo_uri,
        }),
      )
    : null;

  await db.withTransactionAsync(async () => {
    for (const invoice of pending) {
      const customer = customersById.get(invoice.customer_id);
      const customerJson = customer
        ? serializeSnapshot(toCustomerSnapshot({ ...customer, name: invoice.customer_name }))
        : null;
      const fieldKeys = invoice.invoice_type === 'custom' ? (business?.custom_invoice_fields ?? '[]') : null;
      await db.runAsync(
        `UPDATE invoice
         SET business_snapshot = COALESCE(business_snapshot, ?),
             customer_snapshot = COALESCE(customer_snapshot, ?),
             custom_field_keys = COALESCE(custom_field_keys, ?)
         WHERE id = ?`,
        [businessJson, customerJson, fieldKeys, invoice.id],
      );
    }
  });
}

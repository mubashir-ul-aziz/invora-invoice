import * as SQLite from 'expo-sqlite';
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';

import {
  APP_SETTINGS_COLUMN_UPGRADES,
  BACKUP_LOG_COLUMN_UPGRADES,
  BUSINESS_COLUMN_UPGRADES,
  CREATE_TABLES_SQL,
  CUSTOMER_COLUMN_UPGRADES,
  INVOICE_COLUMN_UPGRADES,
  INVOICE_ITEM_COLUMN_UPGRADES,
  ITEM_COLUMN_UPGRADES,
  SUBSCRIPTION_STATE_COLUMN_UPGRADES,
  USER_IDENTITY_COLUMN_UPGRADES,
  schema,
} from './schema';
import { backfillInvoiceSnapshots } from './invoiceSnapshotBackfill';
import { copyLegacyBankAccount } from './legacyBankAccount';

const DATABASE_NAME = 'metriqo.db';

let sqliteConnection: SQLite.SQLiteDatabase | null = null;
let drizzleDb: ExpoSQLiteDatabase<typeof schema> | null = null;
let readyPromise: Promise<void> | null = null;

/**
 * Opens the on-device SQLite database and makes sure the tables this
 * functionality needs exist.
 *
 * Note on migrations: the canonical schema lives in `db/schema.ts` and its
 * SQL shape is generated for documentation/versioning via
 * `node node_modules/drizzle-kit/bin.cjs generate` (see `/drizzle`). Wiring
 * drizzle's `useMigrations` runner requires a Metro bundler asset-loader
 * config step for the generated migration files that could not be verified
 * against a running device/simulator in this environment. To guarantee
 * correct, offline, idempotent persistence today, the app instead applies
 * the equivalent `CREATE TABLE IF NOT EXISTS` statements directly at
 * startup. Both are kept in lockstep by hand; if that becomes error-prone,
 * switching to the generated migrator is a drop-in change behind this same
 * module boundary — nothing outside `data/db` needs to change.
 */
export function getDatabase(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      // `enableChangeListener` powers `subscribeToDataChanges()` — a wake-up
      // hint for automatic backup. The `backup_state` triggers stay the source
      // of truth (the update hook also fires for writes that later roll back).
      sqliteConnection = await SQLite.openDatabaseAsync(DATABASE_NAME, { enableChangeListener: true });
      await sqliteConnection.execAsync('PRAGMA foreign_keys = ON;');
      await sqliteConnection.execAsync(CREATE_TABLES_SQL);
      await ensureBusinessColumns(sqliteConnection);
      await ensureAppSettingsColumns(sqliteConnection);
      await ensureInvoiceColumns(sqliteConnection);
      await ensureInvoiceItemColumns(sqliteConnection);
      await ensureItemColumns(sqliteConnection);
      await ensureCustomerColumns(sqliteConnection);
      await ensureSubscriptionStateColumns(sqliteConnection);
      await ensureUserIdentityColumns(sqliteConnection);
      await ensureBackupLogColumns(sqliteConnection);
      await restartInvoiceNumberingOnce(sqliteConnection);
      // Must never stop the app opening; on failure the marker isn't set, so it retries next launch.
      await copyLegacyBankAccountOnce(sqliteConnection).catch(() => undefined);
      // Must never stop the app opening. It only fills empty columns, so a failure just retries next launch.
      await backfillInvoiceSnapshots(sqliteConnection).catch(() => undefined);
      drizzleDb = drizzle(sqliteConnection, { schema });
    })();
  }
  return readyPromise;
}

/**
 * Backfills `business` columns added after its first release (Phase 2) onto
 * a database that already has the table from before that change. A no-op on
 * a fresh install, since `CREATE_TABLES_SQL` already creates the table with
 * every current column — checked via `PRAGMA table_info` so this never tries
 * to add a column twice (SQLite has no `ADD COLUMN IF NOT EXISTS`).
 */
async function ensureBusinessColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(business);');
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of BUSINESS_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE business ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `app_settings` columns added after its first release (Phase 10
 * only shipped `app_lock_enabled`/`biometric_unlock_enabled`; Phase 11 added
 * the backup-status columns). Same idempotent `PRAGMA table_info` check as
 * `ensureBusinessColumns()` — a no-op on a fresh install.
 */
async function ensureAppSettingsColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(app_settings);',
  );
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of APP_SETTINGS_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE app_settings ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `invoice` columns added after its first release (the per-invoice
 * `currency` snapshot). Same idempotent `PRAGMA table_info` check as
 * `ensureBusinessColumns()`. Any invoice still without a currency (saved
 * before the column existed, or restored from an older backup) is then
 * stamped with the business's currency — the one every amount on it was
 * shown in until now — so its amounts keep their meaning; the stored
 * amounts themselves are never touched.
 */
async function ensureInvoiceColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(invoice);');
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of INVOICE_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE invoice ADD COLUMN ${column} ${definition};`);
    }
  }
  await db.execAsync(
    "UPDATE invoice SET currency = (SELECT currency FROM business LIMIT 1) WHERE currency IS NULL AND EXISTS (SELECT 1 FROM business);",
  );
}

/**
 * Backfills `invoice_item` columns added after its first release (this
 * refactor's `pricing_method` snapshot column). Same idempotent
 * `PRAGMA table_info` check as `ensureBusinessColumns()` — a no-op on a
 * fresh install, since `CREATE_TABLES_SQL` already creates the table with
 * this column.
 */
async function ensureInvoiceItemColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(invoice_item);',
  );
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of INVOICE_ITEM_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE invoice_item ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `item` columns added after its first release (this refactor's
 * `weight_unit`/`length_unit` columns). Same idempotent `PRAGMA table_info`
 * check as `ensureBusinessColumns()` — a no-op on a fresh install.
 */
async function ensureItemColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(item);');
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of ITEM_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE item ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `customer` columns added after its first release (this
 * refactor's `website` column). Same idempotent `PRAGMA table_info` check as
 * `ensureBusinessColumns()` — a no-op on a fresh install.
 */
async function ensureCustomerColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(customer);');
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of CUSTOMER_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE customer ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `subscription_state` columns added after its first release (the
 * Account + Subscription Identity model's `revenue_cat_user_id`). Same
 * idempotent `PRAGMA table_info` check as `ensureBusinessColumns()` — a no-op
 * on a fresh install, since `CREATE_TABLES_SQL` already creates the table
 * with this column.
 */
async function ensureSubscriptionStateColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(subscription_state);',
  );
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of SUBSCRIPTION_STATE_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE subscription_state ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `user_identity` columns added after its first release (the data
 * owner's masked email). Same idempotent `PRAGMA table_info` check as
 * `ensureBusinessColumns()`. Additive only: the existing identity row, and
 * with it the owner of this device's data, is kept as it is.
 */
async function ensureUserIdentityColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(user_identity);');
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of USER_IDENTITY_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE user_identity ADD COLUMN ${column} ${definition};`);
    }
  }
}

/**
 * Backfills `backup_log` columns added after its first release (file name,
 * local file path, Drive file id). Same idempotent `PRAGMA table_info` check
 * as `ensureBusinessColumns()`. Rows logged before this simply have them
 * null, and the history list shows them without file actions.
 */
async function ensureBackupLogColumns(db: SQLite.SQLiteDatabase): Promise<void> {
  const existingColumns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(backup_log);');
  const existingNames = new Set(existingColumns.map((col) => col.name));
  for (const { column, definition } of BACKUP_LOG_COLUMN_UPGRADES) {
    if (!existingNames.has(column)) {
      await db.execAsync(`ALTER TABLE backup_log ADD COLUMN ${column} ${definition};`);
    }
  }
}

/** `PRAGMA user_version` once the invoice counter has been restarted for the `INV-01` format. */
const INVOICE_NUMBER_RESTART_DB_VERSION = 1;

/**
 * One-time step for the switch from `INV-483920-12` to `INV-01` numbering: restarts the invoice counter at 1 so
 * the next new invoice is `INV-01`. Runs once per database, marked by `PRAGMA user_version`, in one transaction so
 * the reset and the marker land together. Existing invoices keep their stored numbers; a new number that an old
 * invoice already uses is skipped by `SqliteBusinessRepository.reserveNextInvoiceNumber()`. A no-op on a fresh install.
 */
async function restartInvoiceNumberingOnce(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  if ((row?.user_version ?? 0) >= INVOICE_NUMBER_RESTART_DB_VERSION) {
    return;
  }
  await db.execAsync(
    `BEGIN; UPDATE business SET next_invoice_number = 1; PRAGMA user_version = ${INVOICE_NUMBER_RESTART_DB_VERSION}; COMMIT;`,
  );
}

/** `PRAGMA user_version` once the legacy bank account number has been copied into a payment method. */
const LEGACY_BANK_COPY_DB_VERSION = 2;

/**
 * One-time step for the switch from the single "Bank Account Number" field to payment methods: copies the number
 * into a Bank payment method (`copyLegacyBankAccount`). Runs once per database, marked by `PRAGMA user_version`, so
 * deleting that method later never brings it back. `business.bank_account_number` itself is left as it is.
 * A no-op on a fresh install or when no number was ever saved.
 */
async function copyLegacyBankAccountOnce(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  if ((row?.user_version ?? 0) >= LEGACY_BANK_COPY_DB_VERSION) {
    return;
  }
  await copyLegacyBankAccount(db);
  await db.execAsync(`PRAGMA user_version = ${LEGACY_BANK_COPY_DB_VERSION};`);
}

/**
 * Calls `listener` with the table name whenever a row of the app database
 * changes (SQLite update hook). Only a hint: it fires before commit and for
 * statements that roll back, so consumers must re-read committed state
 * (see `AutoBackupScheduler`). Returns an unsubscribe function.
 */
export function subscribeToDataChanges(listener: (tableName: string) => void): () => void {
  const subscription = SQLite.addDatabaseChangeListener((event) => {
    if (event.databaseFilePath && !event.databaseFilePath.endsWith(DATABASE_NAME)) return;
    listener(event.tableName);
  });
  return () => subscription.remove();
}

export function getDrizzle(): ExpoSQLiteDatabase<typeof schema> {
  if (!drizzleDb) {
    throw new Error('Database not initialized — call getDatabase() first.');
  }
  return drizzleDb;
}

/** Test/dev-only escape hatch so each test file starts from a clean state. */
export function __resetDatabaseForTests(): void {
  sqliteConnection = null;
  drizzleDb = null;
  readyPromise = null;
}

# Metriqo Automatic Backup Architecture

Inspection date: 2026-11-11. Commit: `71d6c72` (branch `dev`, app version 1.0.4, Expo SDK 57, React Native 0.86.3, expo-sqlite 57.0.4).

**Bottom line:** the existing backup code is a sound base, so it should be extended, not rewritten. The payload format, validation, safety copy and atomic restore already work. Automatic backup today is only a "once every 24 hours, when the app is opened" check. It cannot detect changes, has no debounce, retry or concurrency guard, and has two OAuth defects that sign the user out on a single 401 or a flaky refresh. The biggest unknown is not code: the current redirect URI (`metriqo://`) will probably be rejected by Google for an Android OAuth client. Settle that first, on a real device, before building the scheduler.

## How this was verified

| Label | Meaning |
|---|---|
| **Verified** | Read in the source at the commit above, with a file and line reference |
| **[Assumption]** | Inferred, not run. The app was not run on a device or emulator |
| **[Verify]** | External fact (Google, Expo, Android policy) that must be checked before relying on it |

Not done in this phase: no device or emulator run, no real OAuth or Drive call, no `jest` or `tsc` run, and no EAS environment inspection. The local `.env` has `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` **empty**, so Drive has never been exercised from this checkout.

---

## 1. Current architecture

```
App.tsx
 └─ AppLockGate
     └─ AutoBackupRunner  ── load() on mount, runAutomaticBackupIfDue() on ready + every foreground
         └─ SubscriptionRunner → RootNavigator → BackupScreen

state/backupStore.ts (zustand)
  ├─ BackupService            (Drive: backupNow, list, download, delete, prune)
  ├─ LocalBackupService       (Export file, pre-restore safety copy)
  ├─ BackupRestoreService     (prepare = validate + preview, restore = safety copy + apply)
  ├─ GoogleDriveBackupService (interface) ← ExpoGoogleDriveBackupService (OAuth + Drive REST)
  ├─ BackupSettingsRepository (app_settings: auto flag, last backup time/status/error)
  └─ BackupLogRepository      (backup_log: history rows)

BackupPayloadService  — the single backup format, shared by Drive, local files and the unused cloud path
  ├─ BackupRepository (SqliteBackupRepository.exportAll / restoreAll)
  └─ BackupAssetStore (logo read/write as base64)

domain/backup/  — types, validation (zod), checksum (FNV-1a), history merge, formatting
```

| Component | File | What it really does (verified) |
|---|---|---|
| `ExpoGoogleDriveBackupService` | `src/data/backup/googleDrive/ExpoGoogleDriveBackupService.ts` | `expo-auth-session` PKCE code flow. Scopes `openid email drive.appdata` (line 30). Tokens as one JSON blob in `expo-secure-store` under `metriqo_google_drive_tokens` (line 37). Multipart upload to `parents: ['appDataFolder']` (line 258). List with `spaces=appDataFolder`, `pageSize=100`, no paging (line 287). Download with `alt=media`, delete by id. |
| `BackupService` | `src/data/backup/BackupService.ts` | `backupNow(trigger)`: checks sign-in, builds payload, uploads, prunes beyond 10 files, records settings + log row. Never throws, always returns a `BackupLogEntry`. |
| `AutoBackupRunner` | `src/components/backup/AutoBackupRunner.tsx` | Calls `load()` and `runAutomaticBackupIfDue()` on start and on background→active. No timers, no network listener, no OS background task. |
| `runAutomaticBackupIfDue` | `src/state/backupStore.ts:350-365` | Runs when auto is on, the user is signed in, `busy === null`, and 24 h have passed since `lastBackupAt` (`AUTO_BACKUP_INTERVAL_MS`, line 31). Does **not** set `busy`. |
| `BackupPayloadService` | `src/data/backup/BackupPayloadService.ts` | `create()`: export all tables, embed logo as base64, clear `logoUri`, build v2 envelope + checksum. `inspect()`: validate. `apply()`: write logo first, one-transaction replace, roll back logo file on failure. |
| `SqliteBackupRepository` | `src/data/backup/SqliteBackupRepository.ts` | `exportAll()` is 7 independent `select`s in `Promise.all` (line 25-41), **not** in a transaction. `restoreAll()` is one synchronous Drizzle transaction, deletes children first, inserts in chunks of 200. |
| `BackupRestoreService` | `src/data/backup/BackupRestoreService.ts` | `prepare()` reads + validates (nothing changed). `restore()` takes a local safety backup, aborts if it fails, then `apply()`, logs the outcome. |
| `LocalBackupService` | `src/data/backup/LocalBackupService.ts` | Export and safety backup as durable files plus `backup_log` rows. |
| Validation | `src/domain/backup/validation.ts` | Size cap (50 MB), JSON parse, version gate (v1, v2), zod envelope, checksum, logo base64 check, per-row zod, relationship checks, v1 normalisation, invoice party snapshot backfill. |
| Checksum | `src/domain/backup/checksum.ts` | 32-bit FNV-1a over `JSON.stringify({tables, assets})`. Detects corruption. Not cryptographic. Does not include `createdAt`, so it is a pure content fingerprint. |
| Settings | `src/data/backup/SqliteBackupSettingsRepository.ts`, `app_settings` columns `auto_backup_enabled`, `last_backup_at`, `last_backup_status`, `last_backup_error` (`schema.ts:364-372`) | Shared singleton row, created lazily on first write. |
| History | `backup_log` table (`schema.ts:394`), `SqliteBackupLogRepository` (`list/get/add/remove`), `domain/backup/history.ts` merges local rows with the Drive list | No pruning method exists. |
| UI | `src/screens/backup/BackupScreen.tsx` | Drive card with a hard-coded **"Coming soon"** pill (line 247-249), but the sign-in, toggle and "Back up now" buttons are live. Copy says "Automatic daily backup". Export, import, history with share/save/restore/delete. |
| Connectivity | `src/data/subscription/ExpoConnectivityService.ts` (`isOnline`, `subscribe`) | Exists and is used by the subscription store. **Not** used by backup. |
| DB open | `src/data/db/client.ts:42` | `SQLite.openDatabaseAsync('metriqo.db')`, no options. Schema via `CREATE_TABLES_SQL` + `*_COLUMN_UPGRADES`, not the Drizzle migrator. |

Tables in the backup (`domain/backup/types.ts:50-58`): `business`, `social_link`, `item`, `customer`, `invoice`, `invoice_item`, `payment`. Every user-data table in `schema.ts` is covered. Excluded on purpose: `app_settings`, `backup_log`, `subscription_state`, `user_identity`, SecureStore.

---

## 2. Existing working functionality

Working means the code path is complete and correct on reading. None of it has been run on a device.

| # | Capability | Status | Evidence |
|---|---|---|---|
| 10 | `appDataFolder` + `drive.appdata` scope | **Verified working in code** | `ExpoGoogleDriveBackupService.ts:30,258,287`. The app cannot see the user's normal Drive files. |
| 11a | Secure token storage | **Verified** | SecureStore, never in SQLite or the payload |
| 11b | Token refresh before expiry | **Partly working** | 60 s margin, `refreshAsync` (line 136-163). Defects in §3. |
| 12 | Consistent snapshot | **Partly working** | All rows read, but not in one transaction. See §3. |
| 13 | Checksum + corruption detection | **Verified** | `validation.ts:434`, typed `BackupValidationError` reasons |
| 14a | Retention after successful upload only | **Verified** | `BackupService.ts:52-53`, prune runs after upload, best-effort |
| 15 | Atomic restore + pre-restore safety copy | **Verified** | `BackupRestoreService.restore()`, `SqliteBackupRepository.restoreAll()` |
| 16 | Logo restore | **Verified** | Embedded base64 in v2, written to `documentDirectory/branding/` before the transaction, removed on failure |
| 17 | Status + history UI | **Verified** | Last success, last attempt, last error, merged local + Drive history with actions |
| 18 | Old JSON backups | **Verified** | v1 and v2 restore. Unknown newer versions are rejected with "update the app". |
| 8 | Startup + foreground check | **Verified** | `AutoBackupRunner` |
| — | RevenueCat separation | **Verified** | Drive tokens live only in SecureStore under their own key. `user_identity.google_user_id` exists but is always `null` (`IdentityService.ts:29`) and nothing in the backup code reads or writes identity or subscription state. Restore never touches `subscription_state` or `user_identity`. |
| — | Offline-safe failure | **Verified** | `backupNow` only reads the DB, failures are logged, never thrown |

---

## 3. Missing or broken functionality

### 3.1 Against the 18 requirements

| # | Requirement | Status | Finding |
|---|---|---|---|
| 1 | Detect committed mutations | **Missing** | Nothing observes writes. Mutations happen in 18 repository methods across 6 `Sqlite*Repository` files, plus startup backfills in `client.ts` and `invoiceSnapshotBackfill.ts`. |
| 2 | Persist pending state | **Missing** | Only `last_backup_at`. No revision, dirty flag or hash. |
| 3 | 2-minute debounce | **Missing** | Fixed 24 h interval |
| 4 | Coalesce changes | **Missing** (implicitly true with a 24 h interval) | — |
| 5 | Skip unchanged data | **Missing** | Every due run uploads, even if nothing changed |
| 6 | Exponential backoff | **Missing** | A failure just waits for the next foreground |
| 7 | Retry on reconnect | **Missing** | `ExpoConnectivityService` exists but is not wired to backup |
| 8 | Startup + foreground | Working | — |
| 9 | Background execution | **Missing** | `expo-background-task` and `expo-task-manager` are **not installed** (SDK 57 bundles `~57.0.21` for both, per `node_modules/expo/bundledNativeModules.json`) |
| 10 | appDataFolder | Working | — |
| 11 | Token refresh, account switch | **Broken** | See D1-D3 below |
| 12 | Consistent snapshot | **Weak** | See D5 |
| 13 | Checksum | Working, weak hash | FNV-1a 32-bit is fine for corruption, too weak to rely on alone for "unchanged" decisions |
| 14 | Retention + upload verification | **Partly broken** | See D6-D8 |
| 15 | Atomic restore | Working, but **not exclusive** | See D4 |
| 16 | Logos and assets | Working, one data-loss risk | See D10 |
| 17 | Status UI | **Misleading** | "Coming soon" pill beside live buttons, "daily" copy, no pending or retry state |
| 18 | Old JSON files | Working | — |

### 3.2 Defects found

| # | Severity | Defect | Evidence |
|---|---|---|---|
| D1 | **Critical** | **The OAuth redirect URI will probably be rejected on Android.** `makeRedirectUri({ scheme: 'metriqo' })` produces a `metriqo://…` URI. Google disabled custom URI scheme redirects for Android OAuth clients by default (2023). It can be re-enabled per client under *Advanced settings*, only as a fallback, and the accepted form is tied to the package name, not an arbitrary scheme. A Web-type client never accepts custom schemes. **[Verify]** on a release build. | `ExpoGoogleDriveBackupService.ts:181`, `app.json` `"scheme": "metriqo"` |
| D2 | **High** | **Any 401 signs the user out permanently.** On 401, `driveFetch` calls `clearTokens()`, which deletes the refresh token too. The retry then hits `loadTokens() === null` and throws `NotSignedInError`. The intended "force a refresh" never happens. | `ExpoGoogleDriveBackupService.ts:244-249` |
| D3 | **High** | **A transient refresh failure also signs the user out.** Any error from `refreshAsync` (timeout, DNS, captive portal) clears the tokens. Only `invalid_grant` should do that. | line 159-162 |
| D4 | **High** | **Backup and restore are not mutually exclusive.** `runAutomaticBackupIfDue` never sets `busy`, so a restore can start mid-upload, and two quick foreground events can start two uploads. The store relies on the screen disabling buttons; nothing enforces it. | `backupStore.ts:350-365` |
| D5 | Medium | **Export is not a single snapshot.** Seven separate async `select`s. A write that lands between them can produce, for example, a payment whose invoice is missing. Validation would then reject the backup on restore. Low probability, but automatic backups after every change raise it. | `SqliteBackupRepository.ts:25-41` |
| D6 | Medium | **Pruning deletes any file in `appDataFolder`**, not only Metriqo backup files, and ignores which device made it. Two phones on one Google account prune each other's backups. A future state file would also be deleted. | `BackupService.ts:117-127` |
| D7 | Medium | **No upload verification.** Success means "HTTP 2xx and JSON parsed". The returned `size` is not compared and `md5Checksum` is not requested. | `ExpoGoogleDriveBackupService.ts:269,281` |
| D8 | Medium | **Retention of 10 newest is unsafe with frequent backups.** With a 2-minute debounce, one busy afternoon can push out every backup older than that afternoon, which removes the ability to undo a mistake from yesterday. | `types.ts` `BACKUP_RETENTION_COUNT = 10` |
| D9 | Medium | **Multipart upload is only meant for small files.** Google documents multipart for files up to 5 MB and resumable upload above that **[Verify]**. A payload with a large logo plus years of invoices can pass that. | `ExpoGoogleDriveBackupService.ts:256-283` |
| D10 | Medium | **The logo points at the image picker's cache file.** `LogoPicker` saves `result.assets[0].uri` directly. Android can clear the cache, and `readImage()` then silently returns `null`, so backups quietly stop including the logo. Only restored logos are copied to durable storage. | `LogoPicker.tsx:31`, `ExpoBackupAssetStore.ts` |
| D11 | Low | **`listBackups` reads only the first 100 files** and has no `nextPageToken` handling. | line 287 |
| D12 | Low | **`backup_log` is never pruned.** Frequent automatic backups and failed retries will grow it without limit, and the whole table is loaded into the screen. | `SqliteBackupLogRepository.ts` |
| D13 | Low | **Account switching leaves stale history.** Log rows keep `remoteFileId`s from the previous Google account. Restoring or deleting them then fails with a Drive 404. No account id is stored with the row or the token (only `email`). | `backup_log` schema, `StoredTokens` |
| D14 | Low | **Error detail is lost.** `DriveUnavailableError` carries only a message, so the caller cannot tell 403 quota, 429 rate limit, 5xx and other 4xx apart, which retry logic needs. | line 250-252 |

---

## 4. Recommended technical design

### 4.1 Principles

1. **SQLite holds the truth.** Pending state lives in the database, so it survives a kill or crash. JavaScript timers are only an in-process optimisation, rebuilt from the database on every start.
2. **Dirty means committed.** The revision counter is bumped by SQLite triggers inside the same transaction as the change. A rollback undoes the bump.
3. **Never lose a newer change.** An upload records the revision it read. Afterwards only `backed_up_revision = max(backed_up_revision, snapshotRevision)` is written. If the data revision moved during the upload, the state stays dirty.
4. **One backup or restore at a time.** One in-process lock shared by Drive backup, export, safety copy and restore.
5. **Reuse, don't duplicate.** `BackupService.backupNow()` stays the only upload path. The new scheduler decides *when*; it does not build or upload payloads itself.
6. **Keep the file format.** Stay on `formatVersion: 2`. New metadata goes into Drive `appProperties` and local tables, not the payload, so every existing file and every older app build stays compatible.

### 4.2 Change detection: revision counter via triggers

New single-row table, created in `CREATE_TABLES_SQL`:

```sql
CREATE TABLE IF NOT EXISTS backup_state (
  id TEXT PRIMARY KEY NOT NULL,              -- always 'default'
  data_revision INTEGER NOT NULL DEFAULT 0,  -- bumped by triggers on every committed change
  last_changed_at INTEGER,                   -- epoch ms of the latest change (debounce anchor)
  backed_up_revision INTEGER NOT NULL DEFAULT 0,
  last_uploaded_hash TEXT,                   -- SHA-256 of the uploaded content (see 4.4)
  last_uploaded_account TEXT,                -- Google `sub` the hash belongs to
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,                   -- backoff gate (epoch ms), null = no gate
  blocked_reason TEXT,                       -- 'signed_out' | 'quota' | null: stop retrying until the user acts
  install_id TEXT                            -- random per install, NOT the RevenueCat id
);
INSERT OR IGNORE INTO backup_state (id) VALUES ('default');
```

One trigger per table and operation (7 tables × INSERT/UPDATE/DELETE = 21), generated from a list in `schema.ts`:

```sql
CREATE TRIGGER IF NOT EXISTS backup_dirty_customer_ins AFTER INSERT ON customer BEGIN
  UPDATE backup_state
     SET data_revision = data_revision + 1,
         last_changed_at = CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
   WHERE id = 'default';
END;
```

Why triggers instead of wrapping repositories:
- They fire only for committed writes, inside the writer's transaction, so they meet "dirty only after commit" exactly.
- They cover every write path, including startup backfills, `reserveNextInvoiceNumber`, restore, and any repository added later.
- They need no change to the 18 mutation methods or the in-memory test doubles.

Costs: a restore of N rows runs N tiny single-row updates in the same transaction. That is acceptable at this data size **[Assumption]**, so measure it on a device with a large dataset. Startup backfills will mark data dirty once; the hash check in 4.4 makes that free.

Why not a separate `dirty` boolean: a boolean can't tell "changed during upload" from "unchanged", so it breaks principle 3.

### 4.3 Waking the scheduler: SQLite change listener as a hint

Open the DB with `SQLite.openDatabaseAsync('metriqo.db', { enableChangeListener: true })` and subscribe with `SQLite.addDatabaseChangeListener` (both verified in `expo-sqlite@57.0.4` typings). On an event whose `tableName` is one of the 7 backed-up tables, call `scheduler.notifyChanged()`.

The listener uses `sqlite3_update_hook`, which fires **before** commit and also for statements that later roll back. That is fine because the event is only a hint: the scheduler re-reads `backup_state` before it acts.

Fallback if the listener misbehaves on device: call `notifyChanged()` from the zustand stores after each successful mutation. The trigger still holds the truth either way.

### 4.4 Skip-unchanged with a content hash

- Compute `SHA-256` of the exact `checksumInput(2, tables, assets)` string with `expo-crypto`'s `digestStringAsync` (already installed). Do not change the payload's FNV `checksum`, which old builds still need.
- Make `exportAll()` deterministic: `ORDER BY id` on every select. Without it, row order could change after a restore or VACUUM and produce a false "changed".
- Before uploading: if `hash === last_uploaded_hash` **and** the Google account `sub` is unchanged, set `backed_up_revision = snapshotRevision`, reset failures and do not upload. Log nothing, or log a quiet "unchanged" entry, as a product decision.
- Manual "Back up now" always uploads.

### 4.5 Consistent snapshot

Read `backup_state.data_revision` and all 7 tables inside **one** read transaction. Two workable options:
- **Recommended:** a synchronous Drizzle `db.transaction((tx) => { … .all() … })`, the same pattern `restoreAll()` already uses. JavaScript is single-threaded and the call is synchronous, so no other query can interleave. It blocks the JS thread for the read only, which is a few ms to tens of ms for small-business data **[Assumption: measure]**.
- `withExclusiveTransactionAsync`: an async alternative, but writers then fail with `database is locked` instead of waiting, so every repository would need retry handling.

The logo file is read after the transaction. Its path comes from the snapshot, and the logo is not covered by the revision, so a logo change is still caught by the `business.logo_uri` update trigger.

### 4.6 Scheduler and single-flight runner

New pure TypeScript class `AutoBackupScheduler` with injected clock, timer, connectivity, Drive sign-in check, `BackupService`, `BackupStateRepository` and lock. No React, so it can be unit-tested with fake timers.

```
check(reason: 'startup' | 'foreground' | 'change' | 'online' | 'timer' | 'background')
  if auto disabled or not signed in or blocked_reason            → stop (clear timer)
  state = read backup_state
  if data_revision <= backed_up_revision                         → stop
  dueAt = max(last_changed_at + 120_000, next_attempt_at ?? 0)
  if now < dueAt                                                 → arm timer for dueAt - now; stop
  if offline                                                     → stop (the online listener will call check)
  lock.tryRun('auto_backup', runOnce)                            → if busy, stop (re-checked when the lock frees)

runOnce
  snapshot = payloads.createSnapshot()                           // revision R + tables + hash, see 4.5
  if unchanged (4.4)                                             → markBackedUp(R); return
  entry = backupService.backupNow('automatic', { snapshot })     // existing method, extended
  success → markBackedUp(R, hash, account); failures = 0; next_attempt_at = null
  failure → classify (4.7)
  finally → check('timer') once more: picks up changes made during the upload
```

- `markBackedUp(R)` is `UPDATE backup_state SET backed_up_revision = MAX(backed_up_revision, R) …`. It never writes `data_revision`.
- **Debounce:** "2 minutes after the last change" comes from `last_changed_at`, which every trigger moves. Several changes become one upload. After a restart, the persisted `last_changed_at` gives the same due time.
- The 24 h `AUTO_BACKUP_INTERVAL_MS` goes away. "Due" now means "dirty and quiet for 2 minutes".

### 4.7 Retry with bounded exponential backoff

Extend `DriveUnavailableError` with `status` and `reason`, parsed from the Drive error body (`error.errors[0].reason`). Then:

| Error | Action |
|---|---|
| `OfflineError` | Not a failure. No backoff, no log row. Wait for the connectivity event. |
| `NotSignedInError` / `invalid_grant` | `blocked_reason = 'signed_out'`. No retries. UI shows "Reconnect Google Drive". |
| 403 `storageQuotaExceeded` | `blocked_reason = 'quota'`. No retries until the user acts or a manual backup succeeds. |
| 429, 403 `rateLimitExceeded` / `userRateLimitExceeded`, 5xx, timeout | Backoff: `next_attempt_at = now + min(60 min, 1 min × 2^(failures-1))` with ±20 % jitter. |
| Other 4xx, local errors (payload build, logo read) | Backoff as above. After 6 consecutive failures, cap at 6 h and show a persistent warning. |

To keep the history readable, write a `backup_log` failure row only on the first failure of a streak and on blocking errors. Later attempts update `last_backup_error` on `app_settings` only.

### 4.8 Triggers that start a check

| Trigger | Source | Status |
|---|---|---|
| App start | `AutoBackupRunner` after `load()` | Exists, change the call |
| Foreground | `AppState` in `AutoBackupRunner` | Exists, change the call |
| Data change | SQLite change listener → `notifyChanged()` | New |
| Network back | `getConnectivityService().subscribe()` (reuse the subscription module's service) | New wiring, no new service |
| Debounce or backoff timer | `setTimeout` inside the scheduler, only while the JS runtime is alive | New |
| Background | `expo-background-task` (optional phase, 4.9) | New dependency |

Also on `AppState → background`: if dirty and the debounce has not expired, do **not** start an upload. The OS may kill the process mid-upload, and an interrupted multipart upload leaves no file, so nothing is lost, but nothing is gained either. The persisted state carries it to the next start or background run.

### 4.9 Best-effort background execution (optional, separate phase)

Verified: neither `expo-background-task` nor `expo-task-manager` is installed. SDK 57 bundles `~57.0.21` of both.

If added:
- Android runs it through WorkManager. The minimum interval is **15 minutes** and the OS decides the actual timing; runs can be delayed for hours or skipped under Doze or App Standby, or after the user force-stops the app. iOS uses `BGTaskScheduler` with even less predictability. Treat it as "maybe", never as the guarantee.
- The task must be defined at module top level (`index.ts`, before `registerRootComponent`) and calls `scheduler.check('background')`. That needs the DB, SecureStore and `fetch` in a headless JS context, which is supported, but **[Verify] on device** that SQLite opening and SecureStore reads work from the headless task on Android 14+.
- The background run must use the same lock and state. Two JS runtimes (foreground and headless) do **not** share an in-memory lock, so add a lease row: `backup_state.lease_until`, claimed with `UPDATE … WHERE lease_until IS NULL OR lease_until < now`. That makes single-flight hold across processes.
- Needs a new development and production build (native module). An OTA update is not enough.

Recommendation: ship foreground-only first (sections 4.2-4.8). Add the background task once the foreground path is proven on devices.

### 4.10 Concurrency: one lock for backup and restore

New `BackupOperationLock` (in-process mutex plus the optional DB lease from 4.9):
- `tryRun(kind, fn)` for automatic backups: skip if busy.
- `run(kind, fn)` for manual backup, export and restore: fail fast with "A backup is in progress, try again in a moment" rather than queueing a restore behind an upload.
- Used inside `BackupService.backupNow`, `LocalBackupService.write` and `BackupRestoreService.restore`, so the guarantee holds no matter which store or screen calls them. `backupStore.busy` stays a UI flag only.
- While a restore holds the lock, the scheduler cannot start. After a successful restore the triggers will have marked data dirty; the hash check then decides whether the restored data needs uploading.

### 4.11 OAuth: fix and decide the sign-in mechanism

Fix in place (whichever mechanism is chosen):
- **D2:** on 401, mark the access token expired (`expiresAt = 0`) and retry once. Never delete the refresh token there.
- **D3:** clear tokens only when the token endpoint returns `invalid_grant`. Other refresh errors become `OfflineError` or `DriveUnavailableError`.
- Store the Google `sub` (from the `openid` userinfo already fetched) next to `email`. Use it to detect an account switch: a different `sub` resets `last_uploaded_hash` and marks old-account history rows as unavailable (D13).
- Sign-out revokes the refresh token (exists), clears `backup_state` upload fields, and sets `blocked_reason = 'signed_out'`.
- Add a single-flight guard on refresh, so two concurrent calls don't both refresh with the same refresh token.

Then choose how to obtain the token. **This is the decision to make first:**

| Option | What it takes | Risk |
|---|---|---|
| **A. Keep `expo-auth-session`** with an Android OAuth client and its custom URI scheme re-enabled in *Advanced settings* | Change the redirect to the form Google accepts for that client (package-name scheme, e.g. `com.metriqo.invoice:/oauth2redirect` **[Verify]**), and add that scheme to `app.json` (`"scheme": ["metriqo", "com.metriqo.invoice"]`) so the intent filter exists | Google calls this a fallback and could restrict it further. Lowest code change. |
| **B. Native Google sign-in** (`@react-native-google-signin/google-signin`, using Android Credential Manager / Authorization API) requesting `drive.appdata` | New dependency and config plugin, new native build. Access token from the SDK; Google handles refresh. | Google's recommended route for Android. More moving parts; the free and paid editions of that library differ **[Verify]**. |

Recommendation: **try A first on a preview build** because it reuses all existing code. If Google refuses the redirect or flags the client, move to B; the `GoogleDriveBackupService` interface does not change, only the token source inside the Expo implementation.

### 4.12 Upload, verification and retention

- **Metadata:** upload with `appProperties: { app: 'metriqo-invoice', kind: 'auto' | 'manual', formatVersion: '2', contentHash, installId }`, and request `fields=id,name,createdTime,size,md5Checksum,appProperties`.
- **Verification:** compare returned `size` with the local UTF-8 byte length and `md5Checksum` with a local MD5 (`expo-crypto` supports MD5). On mismatch, delete the new file and treat it as a retryable failure. Only then advance `backed_up_revision` and prune.
- **Large files:** use resumable upload above 4 MB (D9). Below that, keep multipart.
- **Listing:** filter with `q=appProperties has { key='app' and value='metriqo-invoice' }`, and also accept the legacy `metriqo-backup-*.json` name pattern so files uploaded before this change still show. Follow `nextPageToken` (D11).
- **Retention:** only prune files this install made (`installId` match, or legacy files when nothing else is present). Keep:
  - the newest 5 backups,
  - plus the newest backup of each of the last 7 days,
  - plus the newest backup of each of the last 4 weeks,
  - and never the file just uploaded or the only remaining file.

  That caps each install at roughly 16 files. Manual backups count toward the same limit, so users don't fill their Drive by tapping.
- **Rate:** worst case is about 30 automatic uploads an hour (one per 2 min of continuous editing), each about 3-5 requests. That is far below Drive's per-user quotas **[Verify current numbers in the Cloud Console quota page]**. Optional: a floor of 10 minutes between automatic uploads during long editing sessions.
- **Storage:** small-business data without a logo is typically under 1 MB **[Assumption]**. A large logo dominates: about 1.33× its size in base64, in every copy. 16 copies of a 5 MB logo is about 100 MB of the user's Drive quota. Resize logos on pick (D10 fix) to keep each copy small.

### 4.13 Logo and asset durability

Fix D10 at the source: when a logo is picked, resize it (for example a 512 px max side) and copy it into the managed `documentDirectory/branding/` directory, then save that path. The resize can use `expo-image-manipulator` (new dependency) or the picker's own `quality` and crop with a copy only. One-time startup migration: if `business.logo_uri` points outside the managed directory and the file still exists, copy it in. No other local assets exist today (no signatures or attachments), so nothing else needs backup.

### 4.14 Encryption and privacy

Verified: Drive and exported files are plain JSON. They contain customer names, phones, emails, addresses, invoice amounts and the business tax ID.

- `appDataFolder` is hidden from the Drive UI and other apps, and Google encrypts at rest. The data is still readable by Google and by anyone who controls the Google account **[Verify whether appDataFolder content is included in Google Takeout]**.
- The existing `ExpoBackupEncryptionService` (AES-256-GCM, key in SecureStore) is **not** suitable here: the key never leaves the device, so a backup could not be restored after a lost or reset phone, which is the main point of the feature.
- Real end-to-end encryption needs a user passphrase plus a key derivation function, and a lost passphrase means lost backups. That is a product decision and a format v3 change.

Recommendation for this release: no payload encryption. State plainly in the privacy policy and on the Backup screen that backups are stored in the user's own Google Drive app folder and are not end-to-end encrypted. Revisit passphrase encryption after launch.

### 4.15 Status and history UI

On `BackupScreen.tsx`:
- Remove the "Coming soon" pill once the client ID is in EAS and OAuth passes on a release build. Until then, hide the Drive card entirely instead of leaving live buttons beside "Coming soon" (matches the "omit unsupported UI" rule).
- Rename the toggle "Automatic backup" with the description "Backs up about 2 minutes after you make changes, while Metriqo is open". Replace the 24 h platform note.
- New status line, derived from `backup_state` + settings: *Up to date* · *Changes waiting (backs up in ~1 min)* · *Waiting for internet* · *Retrying at 14:05* · *Reconnect Google Drive* · *Google Drive is full*.
- History: hide or label rows from a different Google account. Cap the list (for example the latest 100 rows) and prune `backup_log` beyond 200 rows, never deleting rows that point at an existing local file.

Plan gating: the feature audit suggests automatic backup could be a paid benefit. That is a subscription change and out of scope here. The scheduler takes a single `isAutoBackupAllowed()` input, so gating can be added later without touching the backup code.

---

## 5. Exact implementation file list

### 5.1 Existing files to modify

| File | Change | Reuses | Tests to add or update |
|---|---|---|---|
| `src/data/db/schema.ts` | `backupState` Drizzle table, `backup_state` DDL + `INSERT OR IGNORE`, 21 triggers generated from a table list, add `backup_log.account_id` to `BACKUP_LOG_COLUMN_UPGRADES` | `CREATE_TABLES_SQL`, `*_COLUMN_UPGRADES` pattern | Trigger tests against `testSqliteDatabase.ts` if it runs real SQLite (check first). Otherwise device-only. |
| `src/data/db/client.ts` | Open with `{ enableChangeListener: true }`, `ensureBackupLogColumns` picks up the new column automatically | Existing open and upgrade flow | — |
| `src/data/backup/SqliteBackupRepository.ts` | `exportSnapshot()`: one synchronous read transaction, `ORDER BY id`, returns `{ revision, tables }`. Keep `exportAll()` delegating to it. | Sync transaction pattern from `restoreAll()` | Device test |
| `src/data/backup/BackupRepository.ts`, `InMemoryBackupRepository.ts` | Add `exportSnapshot()` to interface and test double | — | Update existing tests |
| `src/data/backup/BackupPayloadService.ts` | `create()` returns `revision` and `contentHash` (SHA-256 via injected hasher) | `buildBackupPayload`, `serializeBackupPayload` | Hash is stable for identical tables; changes with one field |
| `src/data/backup/BackupService.ts` | Acquire lock; accept a pre-built snapshot; pass `appProperties`; verify upload; new retention policy filtered by `installId`; return an error classification alongside the entry; write `account_id` | Existing `backupNow`, `pruneOldBackups`, log + settings writes | Retention matrix, never prunes other installs or the new file, verification mismatch deletes and fails, failure leaves revision untouched |
| `src/data/backup/LocalBackupService.ts` | Run `write()` under the lock | — | Export while auto backup runs is rejected cleanly |
| `src/data/backup/BackupRestoreService.ts` | Run `restore()` under the lock | Safety copy + apply flow | Restore during backup is refused with a clear message, nothing changed |
| `src/data/backup/googleDrive/GoogleDriveBackupService.ts` | `DriveUnavailableError.status/.reason`; `uploadBackup(name, content, appProperties)`; `DriveBackupFile.md5Checksum/appProperties`; `getAccountId()` | — | — |
| `src/data/backup/googleDrive/ExpoGoogleDriveBackupService.ts` | D1 redirect, D2, D3, refresh single-flight, store `sub`, parse error body, resumable upload above 4 MB, `appProperties` filter + paging | Existing PKCE flow, SecureStore storage | No Jest (native). Extract the pure parts (error classification, multipart and resumable request building, retention selection) into `domain/backup` and test them there. |
| `src/data/backup/googleDrive/FakeGoogleDriveBackupService.ts` | Mirror new methods; inject 401, 429, 403 quota, size mismatch | — | Used by every new test |
| `src/data/backup/SqliteBackupLogRepository.ts`, `BackupLogRepository.ts`, `InMemoryBackupLogRepository.ts` | `prune(maxRows)`, `account_id` | — | Prune keeps rows with existing local files |
| `src/domain/backup/types.ts` | `BackupState` type, retention constants, remove `BACKUP_RETENTION_COUNT` once the new policy lands | — | `types.test.ts` |
| `src/domain/backup/history.ts` | Account-aware merge | — | `history.test.ts` |
| `src/state/backupStore.ts` | Remove 24 h logic; expose scheduler status (`pending`, `waitingForNetwork`, `retryAt`, `blockedReason`); `signIn/signOut` notify scheduler; reset hash on account change | Existing store shape | Rewrite the `runAutomaticBackupIfDue` describe block against the scheduler |
| `src/components/backup/AutoBackupRunner.tsx` | Construct and start the scheduler, wire AppState, connectivity and DB change listener, stop on unmount | Existing AppState pattern | RNTL: startup check, foreground check, online check (`FakeConnectivityService`) |
| `src/data/container.ts` | `getBackupStateRepository()`, `getBackupOperationLock()`, `getAutoBackupScheduler()`; inject lock into the 3 services | Existing lazy singleton pattern, `getConnectivityService()` | — |
| `src/screens/backup/BackupScreen.tsx` | Status line, copy, remove or hide "Coming soon", account labels | `FieldToggleRow`, `SummaryRow` | `BackupScreen.test.tsx`: each status state renders |
| `src/components/businessCard/LogoPicker.tsx` (+ the store that saves the profile) | Copy, and optionally resize, the picked logo into managed storage | `ExpoBackupAssetStore.writeLogo` directory | Store test with `InMemoryBackupAssetStore` |
| `app.json` | Add the package-name scheme if option A is chosen; add the `expo-background-task` plugin in the optional phase | — | — |
| `.env.example` | Document the Android client ID and that EAS needs it | — | — |
| `IMPLEMENTATION_STATUS.md` | Replace the "not a background job / daily" limitation text | — | — |

### 5.2 New files (only these)

| New file | Why it can't live in an existing file |
|---|---|
| `src/data/backup/BackupStateRepository.ts` + `SqliteBackupStateRepository.ts` + `InMemoryBackupStateRepository.ts` | Owns `backup_state`, separate from `app_settings` (user settings) and following the repository + in-memory double convention |
| `src/data/backup/BackupOperationLock.ts` | Shared by three services; putting it in any one of them creates a dependency cycle |
| `src/data/backup/AutoBackupScheduler.ts` | Decides *when* to run. Calls `BackupService` and never uploads itself, so it is not a second backup service. |
| `src/domain/backup/retryPolicy.ts` | Pure backoff + error classification |
| `src/domain/backup/retention.ts` | Pure "which Drive files to delete" selection |
| Tests: `AutoBackupScheduler.test.ts`, `BackupOperationLock.test.ts`, `retryPolicy.test.ts`, `retention.test.ts`, `InMemoryBackupStateRepository.test.ts` | — |
| Optional phase: `src/data/backup/backgroundBackupTask.ts` | Top-level `TaskManager.defineTask`, imported from `index.ts` |

### 5.3 Dependencies

| Dependency | Needed for | When |
|---|---|---|
| None | Core (sections 4.2-4.8, 4.10, 4.12, 4.15): `expo-sqlite`, `expo-crypto`, `expo-network`, `expo-secure-store`, `expo-auth-session` are already installed | Phase 1 |
| `expo-background-task` + `expo-task-manager` (`~57.0.21`, via `npx expo install`) | Background runs | Optional phase. Needs a new native build. |
| `expo-image-manipulator` | Logo resize | Optional. Copying without resizing needs nothing new. |
| `@react-native-google-signin/google-signin` | OAuth option B only | Only if option A fails |

---

## 6. Google Cloud and build configuration

| Item | What to set | Notes |
|---|---|---|
| Google Cloud project | One project for Metriqo | — |
| Drive API | Enable **Google Drive API** | Without it every call returns 403 |
| OAuth consent screen | App name, support email, privacy policy URL, authorised domain for that URL; scopes `openid`, `email`, `.../auth/drive.appdata` | **[Verify]** whether `drive.appdata` needs Google verification for your project. While publishing status is *Testing*, only listed test users can sign in and **refresh tokens expire after 7 days**, which will look like random sign-outs in testing. Publish to *In production* before release. |
| OAuth client: **Android** | Package `com.metriqo.invoice` + **SHA-1** fingerprint | You need one entry per signing key: (1) EAS upload or build keystore (`eas credentials` → Android → SHA-1), (2) **Google Play App Signing key** (Play Console → App integrity), which is what users' installs are signed with, (3) a debug or dev keystore if dev builds sign with a different key. Google allows one SHA-1 per Android client, so create one Android client per fingerprint **[Verify]**. |
| Custom URI scheme (option A) | Android client → *Advanced settings* → enable custom URI scheme | See D1. If the setting is missing or refused, use option B. |
| Redirect URI | Option A: the package-name scheme form Google requires for Android clients **[Verify exact form]**, registered as an app scheme in `app.json` | `metriqo://` (current) is not acceptable |
| Client ID in builds | `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` in **EAS** for `development`, `preview`, `production` (`eas env:create … --visibility plaintext`). It is a public client ID, not a secret. | EAS cloud builds don't read `.env`. If dev and release use different SHA-1s and therefore different Android clients, set a different value per EAS environment. |
| No client secret | Android clients have none; the code correctly sends none | Never add a Web client secret to the app |
| iOS (later) | iOS OAuth client with bundle id `com.metriqo.invoice`, reversed client ID scheme | Not needed for the Android launch |
| Quotas | Check Drive API per-user and per-project quotas in the Cloud Console | — |
| Play Console Data safety form | Declare: personal and financial info sent to the user's Google Drive at the user's request, encrypted in transit, user can delete | **[Verify]** wording |

---

## 7. Testing strategy

### 7.1 Automated (Jest, no device)

The scheduler gets fake timers, a fake clock, `FakeConnectivityService`, `FakeGoogleDriveBackupService` and `InMemoryBackupStateRepository`.

| Area | Cases |
|---|---|
| Debounce | One change uploads after 120 s, not before. Five changes 30 s apart produce **one** upload 120 s after the last. A change at 119 s pushes the upload out. |
| Restart | Persisted dirty state with an expired debounce uploads immediately on `check('startup')`; an unexpired one arms a timer for the remainder. |
| Revision safety | A change during upload (revision bumped mid-flight) leaves the state dirty and triggers a second upload; `backed_up_revision` equals the snapshot revision, never the newer one. |
| Unchanged | Same hash + same account means no upload, revision advances. Same hash + different account means upload. |
| Offline | Offline means no attempt, no failure count, no log row. Going online starts the attempt. |
| Backoff | 429, 5xx: delays 1, 2, 4… capped at 60 min, jitter in range. Success resets. |
| Blocking | `invalid_grant` and quota stop retries until sign-in or a manual success. |
| Single-flight | Two `check()` calls at once give one upload. Restore during upload is refused. Auto backup during restore is skipped. Export during upload is refused. |
| Retention | Policy matrix over synthetic file lists; other installs' files are never deleted; the newest file is never deleted. |
| Verification | Size or MD5 mismatch deletes the new file, counts as a failure, revision unchanged. |
| OAuth logic (extracted pure parts) | 401 retries once with a forced refresh and keeps the refresh token; network error during refresh keeps tokens; `invalid_grant` clears them. |
| Compatibility | Existing v1 and v2 fixtures still validate; upload of new files still produces `formatVersion: 2` and the same FNV checksum. |
| Store and UI | Every status line renders; "Coming soon" absent when configured; runner wires AppState and connectivity. |

### 7.2 Android device tests (release-signed preview build, then the Play internal track)

1. **Sign-in** on a preview APK and on a Play-installed build (Play signing key SHA-1). Cancel, wrong account, then a second account.
2. **First backup** appears in history; Drive *Manage apps* shows Metriqo app data with a size.
3. **Debounce:** edit 3 invoices within a minute, wait 2 minutes, see exactly one new Drive file.
4. **Unchanged:** foreground and background repeatedly with no edits, no new files.
5. **Kill test:** edit, then swipe the app away within 2 minutes. Reopen after 5 minutes: it uploads at once.
6. **Mid-upload kill:** large dataset, kill during the upload. Reopen: the state is still dirty, no corrupt file is listed, the next upload succeeds.
7. **Airplane mode:** edit offline, wait, re-enable network with the app open, and see the upload start within seconds.
8. **Flaky network:** throttle or captive portal Wi-Fi; the user must stay signed in.
9. **Token expiry:** leave the app for more than 1 hour, then edit; the token refreshes silently.
10. **Revoked access:** remove Metriqo at myaccount.google.com → *Third-party connections*; the next attempt shows "Reconnect Google Drive" with no retry loop.
11. **Drive full:** use a test account with a full Drive; the quota message appears and retries stop.
12. **Restore on a second device or after reinstall:** logo, invoices, payments and party snapshots match; a safety copy exists; the app refreshes.
13. **Restore while an auto backup is pending:** no overlap, restored data is uploaded afterwards only if it differs.
14. **Old files:** restore a v1 file and a v2 file made by the current build.
15. **Logo durability:** pick a logo, clear app cache in Android settings, back up, restore elsewhere; the logo is present (after the D10 fix).
16. **Large data:** about 5,000 invoice lines and a large logo; time the snapshot (JS freeze), upload (resumable path) and restore.
17. **Doze / App Standby** (optional background phase): `adb shell dumpsys deviceidle force-idle`, then check whether a background run happens; document that it is not guaranteed.
18. **App Lock on:** background backup must not show or bypass the lock screen.

---

## 8. Risks and limitations

| Risk | Impact | Mitigation |
|---|---|---|
| Google rejects the redirect (D1) | Drive cannot be used at all | Decide option A or B first, on a release build |
| Testing-mode refresh tokens expire after 7 days | Testers see sign-outs that will not happen in production | Publish the consent screen before wide testing |
| No guaranteed background run | Changes made just before the app is closed wait until the next open, or a 15 min+ WorkManager window | Persisted state; honest UI copy; optional background task |
| Trigger cost on large restores | Slower restore | Measure; if needed, disable the triggers around `restoreAll()` and bump the revision once inside the same transaction |
| Synchronous snapshot blocks JS | UI jank on very large datasets | Measure; fall back to `withExclusiveTransactionAsync` if over about 100 ms |
| Drive storage growth from logos | User's Drive quota | Logo resize, bounded retention |
| Plain-text backups | Privacy exposure if the Google account is compromised | Disclosure now, passphrase encryption later |
| Two devices on one Google account | Each sees the other's backups; restoring overwrites local data | `installId` in metadata, retention per install, device label in history |
| Update hook fires before commit | Spurious wake-ups | Scheduler re-reads committed state; harmless |
| Schema drift | A new table added later isn't backed up or doesn't mark dirty | Add to the existing rule in the feature audit: new table means payload + validation + **triggers** |
| No device run behind this plan | Unknowns in OAuth, headless tasks and SQLite hooks | Device test list in §7.2 before release |

---

## 9. Step-by-step implementation order

Each step is a separate, testable commit on `dev`.

1. **OAuth spike (half a day, on a device).** Create the Android OAuth client(s), set the client ID in EAS, build a preview APK, and try option A. Decide A or B. Nothing else depends on code yet, and everything else depends on this.
2. **OAuth fixes (D2, D3, `sub`, refresh single-flight, error status and reason).** Small, independently valuable, low risk.
3. **`BackupOperationLock`** in backup, export, safety and restore (D4). Tests first.
4. **`backup_state` table + triggers + `BackupStateRepository`.** Verify on a device that triggers bump on insert, update and delete and do not bump on rollback.
5. **Consistent, ordered snapshot + SHA-256 content hash** in `SqliteBackupRepository` and `BackupPayloadService` (D5).
6. **Upload metadata, verification, paging, resumable upload, and the new retention policy** in `BackupService` and the Drive service (D6, D7, D8, D9, D11).
7. **`AutoBackupScheduler` + retry policy**, wired in `AutoBackupRunner` with AppState, connectivity and the SQLite change listener. Remove the 24 h interval.
8. **UI:** status line, copy, "Coming soon" handling, account-aware history, `backup_log` pruning (D12, D13).
9. **Logo durability** (D10) with the one-time migration.
10. **Device test pass** (§7.2 items 1-16) on a preview build, then the Play internal track.
11. **Optional: background task** with the DB lease, new native build, device tests 17-18.
12. **Docs:** update `IMPLEMENTATION_STATUS.md`, `.env.example`, the privacy policy, and the Play Data safety form.

Estimate for one developer, excluding Google review time **[Assumption]**: steps 1-9 about 5-7 days, step 10 about 1-2 days, step 11 about 1-2 days.

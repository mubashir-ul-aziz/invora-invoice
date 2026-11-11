# Metriqo Automatic Backup: Implementation Report

Date: 2026-11-11. Branch `dev`, on top of `71d6c72`. **Not committed.**

**Status in one line:** foreground automatic Google Drive backup is implemented and passes 1,537 automated tests, but **nothing in it has run on an Android device or against real Google servers yet.** Google sign-in in particular stays unverified until you complete the Google Cloud setup in §4 and run the device tests in §5.

| Check | Result |
|---|---|
| `npx tsc --noEmit` | Passes, 0 errors |
| `npx jest` (full suite) | **218 / 218 suites, 1,537 / 1,537 tests pass** |
| Backup-related suites | 23 suites, 248 tests pass |
| Android device | **Not tested.** No device or emulator was available. |
| Real Google OAuth / Drive | **Not tested.** `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` is empty locally. |

---

## 1. What was built

Follows the order in `METRIQO_AUTO_BACKUP_ARCHITECTURE.md` §9.

### 1.1 OAuth and Drive fixes (D1, D2, D3 and related)

| Fix | What changed |
|---|---|
| **D1: redirect URI** | The redirect is now `com.metriqo.invoice:/oauth2redirect`, the package-name form Google accepts for an Android OAuth client with its custom URI scheme enabled. The old `metriqo://` redirect is gone. `app.json` now registers both schemes (`["metriqo", "com.metriqo.invoice"]`), so existing `metriqo://` links keep working. `EXPO_PUBLIC_GOOGLE_DRIVE_REDIRECT_URI` can override the redirect during device testing. **Whether Google accepts it is unverified.** |
| **D2: 401 signed users out** | A 401 now forces one token refresh and one retry. The refresh token is never deleted on a 401. A second 401 reports "sign in again" but keeps the session. |
| **D3: flaky refresh signed users out** | Tokens are deleted only when Google answers `invalid_grant` (access revoked, or the grant expired). A network failure becomes `OfflineError`; another OAuth error becomes `DriveUnavailableError`. In both cases the session is kept. |
| Single-flight refresh | Concurrent requests share one refresh call. |
| Scope check | If the user unticks the Drive permission on Google's consent screen, sign-in is rejected with a clear message instead of failing on every later backup. |
| Account identity | The OpenID `sub` is stored with the tokens, for account-switch detection. An account chooser (`prompt=select_account`) is always shown. |
| Error detail (D14) | `DriveUnavailableError` now carries `status` and `reason` (`storageQuotaExceeded`, `rateLimitExceeded`, …). |
| Drive requests | Files above 4 MB use resumable upload (D9). The list is paged and filtered to Metriqo files (D11). Deleting an already-deleted file counts as success. Query strings are built by hand, because React Native's `URLSearchParams` is incomplete. |
| Testability | Native calls (SecureStore, auth-session, network, fetch) moved behind an injected `DriveRuntime` (`expoDriveRuntime.ts`). The service had no tests before; it now has 19. |
| RevenueCat separation | Unchanged and verified. Drive tokens stay in their own SecureStore key, and nothing in the backup code reads or writes subscription or identity state. |

### 1.2 Shared operation lock (D4)

`BackupOperationLock` serialises Drive backups (manual and automatic), exports and restores.
- A manual action waits its turn.
- An automatic run skips if anything is running and re-checks when the lock goes idle.
- A restore now waits for an in-flight upload, and no automatic backup can start during a restore.

### 1.3 Persistent revision tracking

- New `backup_state` table plus **21 SQLite triggers**: INSERT, UPDATE and DELETE on each of the 7 backed-up tables.
- The triggers bump `data_revision` and `last_changed_at` inside the writer's own transaction, so a rolled-back write is never counted and a committed one survives an app kill.
- `backed_up_revision` only ever moves forward (`MAX`), so a change made during an upload stays pending.
- **Verified against real SQLite** (Node's `node:sqlite`, through the repo's existing test harness), including the rollback case.

### 1.4 Debounce scheduler, offline handling and retry

`AutoBackupScheduler` decides *when* to back up. It always uploads through `BackupService.runAutomatic()`, so there is still only one upload path.
- **Debounce:** uploads 2 minutes after the **last** change, so a burst of edits becomes one upload. After an app restart it uses the persisted `last_changed_at`.
- **Skip unchanged:** a SHA-256 content hash (`expo-crypto`, already installed). An edit that is undone causes no upload.
- **Offline:** waits for the existing `ConnectivityService` listener. It is not counted as a failure and leaves no history row. If the OS says "online" but Google can't be reached (captive portal), it re-checks after 60 s.
- **Backoff:** 1, 2, 4, 8 … minutes with ±20 % jitter. The cap is 1 h, rising to 6 h after 6 consecutive failures. The schedule is persisted.
- **Stops retrying** when Drive is full or the session is gone, until the user signs in again or a manual backup succeeds.
- **Triggers:** app start, foreground, a committed data change (SQLite update hook, enabled with `enableChangeListener`), network restored, lock idle, and settings changes.
- The 24-hour interval has been removed.

### 1.5 Consistent snapshots (D5)

`SqliteBackupRepository.exportSnapshot()` reads the revision and all 7 tables in **one synchronous transaction**, each table ordered by `id`, so identical data always hashes identically.

### 1.6 Upload verification (D7)

- After upload, Drive's reported `size` is compared with the local UTF-8 byte length, and its `md5Checksum` with a local MD5 when Drive provides one.
- A mismatching file is deleted and the attempt fails, so nothing is marked backed up.
- Uploads carry `appProperties`: `app`, `kind`, `formatVersion`, `installId` and `contentHash`.

### 1.7 Safe retention (D6, D8, D12)

- Pruning runs only after a verified upload, and only on this install's files.
- It keeps the newest 5 backups, plus the newest of each of the last 7 days and of each of the last 4 weeks.
- It never deletes the file just uploaded, another phone's backups on the same Google account, or a file whose timestamp it can't read.
- Device history (`backup_log`) is capped at 200 rows. Rows that point at a local backup file are never pruned.

### 1.8 Backup screen

- The **"Coming soon" pill is removed.** On a build without a Google client ID, the whole Google Drive card is hidden; export and import still work.
- The toggle is renamed **Automatic backup**, with the description "Backs up about 2 minutes after you make changes".
- A new status line shows one of: *Up to date*, *Changes waiting — backs up around 14:05*, *Waiting for an internet connection*, *Backing up now…*, *Couldn't back up — trying again around …*, or *Paused: Google Drive is full / access ended*.
- The platform note now explains foreground-only behaviour and states that backups are not end-to-end encrypted.
- History rows made with a different Google account are shown without actions (D13).

### 1.9 Restore safety and state refresh

- The existing restore flow is kept: validate, preview, safety copy, then one-transaction replace with logo rollback. It now runs under the lock.
- After a successful restore, `refreshAppDataAfterRestore` reloads business profile, digital business card, custom units, customers, dashboard, invoice settings, invoices, pricing method, items and payments. It resets the invoice draft, and **now also reloads per-customer balances and the open customer's activity**.
- It then calls the existing `subscriptionStore.refreshAfterRestore()`. Subscription logic itself is unchanged.
- The scheduler is then notified, so the restored data gets backed up. The hash check skips the upload if the content matches what is already on Drive.

### 1.10 Logo durability (D10)

- A picked logo is now copied out of the image-picker cache into `documentDirectory/branding/` when the business profile is saved.
- Logos saved before this change are migrated the next time the profile loads.
- Old logo files are kept on purpose, because frozen invoice snapshots may still point at them.
- If the copy fails, the original path is kept and saving is never blocked.

### 1.11 Format compatibility

- The backup file format is unchanged: `formatVersion: 2`, same keys, same FNV checksum. A test asserts the exact key set of an uploaded file.
- Existing tests for v1 and v2 restore still pass.
- New metadata lives only in Drive `appProperties` and local tables.

---

## 2. Files changed

### Modified (32)

| Area | Files |
|---|---|
| Google Drive | `src/data/backup/googleDrive/ExpoGoogleDriveBackupService.ts`, `GoogleDriveBackupService.ts`, `FakeGoogleDriveBackupService.ts` |
| Backup services | `src/data/backup/BackupService.ts`, `BackupPayloadService.ts`, `BackupRestoreService.ts`, `LocalBackupService.ts`, `BackupRepository.ts`, `SqliteBackupRepository.ts`, `InMemoryBackupRepository.ts`, `BackupLogRepository.ts`, `SqliteBackupLogRepository.ts`, `InMemoryBackupLogRepository.ts`, `testHarness.ts` |
| Assets | `src/data/backup/files/BackupAssetStore.ts`, `ExpoBackupAssetStore.ts`, `InMemoryBackupAssetStore.ts` |
| Database | `src/data/db/schema.ts` (`backup_state`, triggers, `backup_log.account_id`), `client.ts` (change listener), `testSqliteDatabase.ts` |
| Domain | `src/domain/backup/types.ts`, `history.ts` |
| State / UI | `src/state/backupStore.ts`, `businessProfileStore.ts`, `appDataRefresh.ts`, `src/components/backup/AutoBackupRunner.tsx`, `src/screens/backup/BackupScreen.tsx` |
| Wiring / config | `src/data/container.ts`, `app.json` (scheme array) |
| Tests updated | `src/state/__tests__/backupStore.test.ts`, `src/screens/backup/__tests__/BackupScreen.test.tsx`, `src/domain/backup/__tests__/history.test.ts` |

Also edited: `.env.example`, which documents the Android client ID and the redirect override. It is gitignored by the repo's `.env*` rule, so it won't appear in `git status`.

### New source files (10), plus 8 new test files

`src/data/backup/AutoBackupScheduler.ts`, `BackupOperationLock.ts`, `BackupStateRepository.ts`, `SqliteBackupStateRepository.ts`, `InMemoryBackupStateRepository.ts`, `ContentHasher.ts`, `ExpoContentHasher.ts`, `googleDrive/expoDriveRuntime.ts`, `src/domain/backup/retryPolicy.ts`, `retention.ts`.

### Not changed

Everything under `src/data/subscription/`, `src/domain/subscription/` and the pricing screen; invoice limits; RevenueCat configuration; Cloud Backup. No dependencies were added, and `package.json` is unchanged.

---

## 3. Automated tests

| Suite | Tests | Covers |
|---|---:|---|
| `AutoBackupScheduler.test.ts` (new) | 17 | 2-min debounce, burst coalescing, restart before and after the quiet period, change during upload stays pending, unchanged skip, account switch, offline wait, captive-portal re-check, backoff sequence + one log row per failure streak, quota block cleared by manual backup, signed-out block, overlapping checks, waiting for a restore |
| `ExpoGoogleDriveBackupService.test.ts` (new) | 19 | Sign-in stores `sub`/email, missing-scope rejection, cancel, no client ID, offline sign-in, sign-out revoke, **401 → refresh → retry keeps refresh token (D2)**, second 401, **network and server errors during refresh keep the session (D3)**, `invalid_grant` signs out, single-flight refresh, quota error classification, multipart upload with `appProperties`, resumable upload, paging + Metriqo filter, idempotent delete |
| `BackupService.autoBackup.test.ts` (new) | 16 | Upload tags + revision marking, unchanged file format, stable hash, size and MD5 verification, other install's files never pruned, failed upload never deletes, history pruning keeps local-file rows, automatic unchanged / busy / offline / quiet / quota paths, **restore waits for a running upload, and the upload contains pre-restore data**, export without Drive |
| `SqliteBackupStateRepository.test.ts` (new, **real SQLite**) | 8 | Triggers on every table and operation, **rollback not counted**, device-only tables ignored, `MAX` semantics, failure / reset / install ID |
| `retryPolicy.test.ts` (new) | 12 | Error classification, backoff curve, caps, jitter bounds |
| `retention.test.ts` (new) | 7 | Burst of same-day backups, daily and weekly keep, other installs, keep-new-file, keep-at-least-one, legacy files, bad timestamps |
| `BackupOperationLock.test.ts` (new) | 4 | Ordering, `tryRun`, release on throw, idle callback |
| `businessProfileStore.logo.test.ts` (new) | 4 | Picker logo copied on save, migration on load, unreadable file, no-op cases |
| `backupStore.test.ts` (updated) | 26 | Old 24 h tests replaced by scheduler integration: off states, first backup on enable, no repeat on foreground, waiting for network, sign-in clears block, sign-out, restore notifies the scheduler |
| `BackupScreen.test.tsx` (+2), `history.test.ts` (+2) | — | Drive card hidden without a client ID, status line, different-account rows |

Existing v1 and v2 compatibility tests (`BackupRestoreService.test.ts`, `BackupPayloadService.test.ts`, `validation.test.ts`) pass unchanged.

What automated tests **cannot** prove: real Google OAuth, real Drive responses, the expo-sqlite sync transaction and update hook on device, SecureStore, file copying, and Android lifecycle behaviour.

---

## 4. Configuration you must do (needs your Google Cloud Console access)

I can't do these from here. Until steps 1-6 are done, the Drive card stays hidden, which is the safe default.

1. **Google Cloud project → APIs & Services → Library → enable "Google Drive API".**
2. **OAuth consent screen** (Google Auth Platform):
   - User type *External*; app name *Metriqo*, support email, privacy policy URL, authorised domain.
   - Data access / scopes: `openid`, `.../auth/userinfo.email`, `https://www.googleapis.com/auth/drive.appdata`.
   - Audience: while *Testing*, add your test Google accounts. **Refresh tokens expire after 7 days in Testing mode**, which will look like sign-outs during testing. Publish to *In production* before release. **[Verify]** whether Google requires verification for `drive.appdata` for your project.
3. **Get the SHA-1 fingerprints** of every key that signs a build you'll test:
   - EAS builds: `eas credentials -p android` → select the build profile → copy **SHA1 Fingerprint**.
   - Play-distributed builds: Play Console → your app → *Test and release → App integrity → App signing* → **App signing key certificate SHA-1**. This one is different from the EAS upload key.
   - Local `npx expo run:android` debug builds: `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`.
4. **Credentials → Create credentials → OAuth client ID → Application type "Android"**: package name `com.metriqo.invoice`, plus one SHA-1. Create one Android client per SHA-1 you need.
5. **Open each Android client → Advanced settings → enable "Custom URI scheme" → Save.** Without this, Google rejects the redirect with an error like "Custom URI scheme is not enabled for your Android client".
6. **Put the client ID in EAS for each environment** (cloud builds don't read `.env`):
   ```
   eas env:create --name EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID --value <id>.apps.googleusercontent.com --environment preview --visibility plaintext
   eas env:create --name EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID --value <play-signing-client-id> --environment production --visibility plaintext
   ```
   Use the client whose SHA-1 matches the key that signs that build. For local dev builds, put it in `.env`.
7. **Make a new native build** (`eas build -p android --profile preview`). The new `app.json` scheme adds an Android intent filter, so an OTA update is **not** enough.
8. **No client secret** is needed or allowed. Never put a Web client secret in the app.

If step 5's option is missing for your client, or Google still refuses the redirect, the fallback is native Google sign-in (`@react-native-google-signin/google-signin`). That is a new dependency and a new build, and I have not added it. Only the token source inside `expoDriveRuntime.ts` would change.

---

## 5. Android device testing (release-signed preview build)

Run these on a physical phone with the preview build from §4.7. Use `adb logcat *:S ReactNativeJS:V` to watch JS logs.

| # | Test | Expected |
|---|---|---|
| 1 | Settings → Backup & Restore | Drive card visible, no "Coming soon" |
| 2 | **Sign in with Google**, pick an account | Returns to Metriqo showing "Signed in as …". **If it fails, note the exact Google error text. This is the D1 check.** |
| 3 | Sign in, but untick the Drive permission on Google's screen | Clear "allow Google Drive access" error, stays signed out |
| 4 | Turn **Automatic backup** on | First backup within seconds; history shows "Google Drive · Automatic"; status "Up to date" |
| 5 | Edit 3 invoices within 1 minute | Status "Changes waiting — backs up around HH:MM"; **exactly one** new history row about 2 min after the last edit |
| 6 | Background and foreground the app several times with no edits | No new backups |
| 7 | Edit something, then swipe Metriqo away within 2 min; reopen after 5 min | Backs up right after opening |
| 8 | Airplane mode → edit → wait 3 min | Status "Waiting for an internet connection", no failure row |
| 9 | Turn airplane mode off with the app open | Backup starts within seconds |
| 10 | Captive-portal or no-internet Wi-Fi | Still signed in afterwards; no repeated failure rows |
| 11 | Leave the app for more than 1 h, then edit | Token refreshes silently and the backup succeeds |
| 12 | myaccount.google.com → *Security → Third-party connections* → remove Metriqo → edit | Next attempt: signed out (sign-in shown) or "Paused: … access ended", with no retry loop |
| 13 | Test account with a full Drive | "Paused: your Google Drive is full", with no retries |
| 14 | Back up now, then restore that Drive backup (history → Restore) | Safety backup row, data refreshed on every tab (dashboard, invoices, customers incl. balances, items, payments, business profile, digital card) |
| 15 | Reinstall (or use a second phone), sign in, restore | Logo, invoices, payments and frozen party details match |
| 16 | Restore a v1 file and a v2 file exported by an older build | Both restore |
| 17 | Pick a logo → save → Android *Settings → Apps → Metriqo → Storage → Clear cache* → back up → restore on another device | Logo present (D10) |
| 18 | Large dataset (thousands of invoice lines + large logo) | No noticeable UI freeze during snapshot (measure); upload uses the resumable path above 4 MB |
| 19 | Sign out, sign in with a **different** Google account | A new first backup; old-account history rows show "Saved in a different Google account" |
| 20 | Export / Import with Google signed out | Works without Drive |
| 21 | App Lock on, edit, background the app | Lock unaffected; backup still happens on return |

Please send me the results, especially #2, #11, #12 and #18.

---

## 6. Remaining limitations

1. **Nothing is device-verified.** OAuth (D1), Drive responses, the expo-sqlite synchronous snapshot transaction, the SQLite update hook, SecureStore and the logo copy have only been exercised by tests against fakes or Node SQLite.
2. **Foreground only.** No OS background task was added (`expo-background-task` / `expo-task-manager` are not installed). Changes made right before the app is killed upload on the next start. Adding a background task would need those dependencies, a new native build, and a cross-process lease, because `BackupOperationLock` is in-process only.
3. **No encryption.** Backups are plain JSON in the user's Drive app folder. The screen and the privacy policy should say so.
4. **Logos are copied, not resized.** A large logo is repeated in every retained backup (about 16 copies per install).
5. **iOS isn't configured.** The redirect helper has an iOS branch (reversed client ID), but no iOS client or scheme exists. This is an Android-first launch.
6. **Trigger and snapshot cost on large data is unmeasured** (restore of many rows; JS thread blocked during the snapshot). See device test #18.
7. **Trigger definitions use `CREATE TRIGGER IF NOT EXISTS`.** A future change to a trigger body needs an explicit `DROP TRIGGER` first.
8. **New user-data tables** must be added to `BACKED_UP_SQL_TABLES` (`schema.ts`), `BackupTables` and `validation.ts`, or they won't be backed up or counted as changes.
9. **Automatic backup is not plan-gated.** Gating it would be a subscription change, which was out of scope.
10. Sessions from before `sub` was stored fall back to email as the account ID. There are none in production, because Drive was never enabled.
11. `IMPLEMENTATION_STATUS.md` still describes the old "daily" behaviour and was not updated.
12. A manual "Back up now" pressed during an automatic upload waits for it to finish. The spinner shows "Backing up to Google Drive…" meanwhile.

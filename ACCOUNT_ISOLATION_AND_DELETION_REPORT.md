# Account isolation and account deletion: implementation report

**Date:** 2026-11-25
**Branch:** `dev` (uncommitted working tree, on top of the uncommitted Google Sign-In work)
**Status:** Implemented and covered by automated tests. Not yet tested on a device.

## 1. Account isolation

### Approach: the first account owns the device's data

Business data lives in one on-device SQLite database. Its tables have no account column, and invoice numbering, backups, and the backup-change triggers all assume one dataset. Splitting the data per account (separate database files, or an owner column on every table) would mean a data migration and resetting every store at runtime. That risks existing records, which the brief rules out.

So switching accounts is restricted instead:

- The first Google account that signs in on a device owns the device's business data. If the device was used as a guest first, the guest's data goes to that account.
- The owner is the existing `user_identity.google_user_id`, which Sign Out already kept. It now never changes once set.
- A different Google account is refused at sign-in. The refusal happens before anything is written, before RevenueCat is called, and before the read-only lock is lifted. Its Google session is closed. The user sees: *"The business data on this phone belongs to the Google account a••••@gmail.com. To keep each account's invoices and customers private, only that account can sign in on this phone. Nothing was changed."*
- The owner can always sign back in. The data is there unchanged and becomes writable again.
- Guest mode is unchanged. A device where nobody has signed in is never read-only.

| Layer | What enforces it |
|---|---|
| `AccountService.signIn` | Returns `different_account` for a non-owner. The purchase gate maps this to `sign_in_failed` with the same message, so no purchase can start under that account. |
| `IdentityService.linkGoogleAccount` | Backstop: throws `AccountOwnershipError` and writes nothing if any caller tries to link a non-owner. |
| Read-only lock | Unchanged rule. Because the non-owner can't sign in, the owner's data stays read-only for them. |

### Existing installations

- Additive migration only: `user_identity.owner_email_hint TEXT` (`USER_IDENTITY_COLUMN_UPGRADES`, `ensureUserIdentityColumns()`, drizzle `0012`). No business table is touched.
- An install whose user signed out before this update keeps its owner. It has no email hint, so the refusal message says "another Google account". The hint is filled in the next time the owner signs in.
- If an install had already switched from account A to account B under the old "confirm and continue" dialog, B is now the owner. That hand-over already happened, so it can't be undone safely.

### Limits

- **Viewing.** After Sign Out, the data can still be viewed and exported, by design. Anyone holding the unlocked phone can therefore read it. App Lock (Settings → Security) is the protection for physical access.
- **Google Drive backups.** These use their own Google authorization, separate from Sign-In. A signed-out phone can still create a backup (a read). It can no longer restore or delete one.
- **Lost owner account.** If the owner loses access to their Google account, the data stays read-only on that phone. The only way to start fresh is Android "Clear storage" or reinstalling, which deletes all local data. Export a backup first.

## 2. Read-only audit

Every business write path was checked.

| Path | Before | Now |
|---|---|---|
| Stores: invoices and line items, customers, items, payments, business profile, business card, invoice settings, invoice types, custom units, local and Drive restore | Guarded by `assertBusinessWritable()` | Unchanged |
| **Cloud backup restore** (`cloudBackupStore.restore`) | **Not guarded** | Guarded in the store and on `CloudBackupHistoryScreen` |
| **Deleting a backup file** (`backupStore.deleteItem`) | **Not guarded** | Guarded in the store and on `BackupScreen` |
| **Direct repository calls** that skip the stores | **Not guarded** | Every business repository from `data/container.ts` is wrapped by `data/guard/businessWriteGuards.ts`. Its writes reject with `ReadOnlyModeError` before SQLite is touched, and reads pass through. |
| `BackupRepository.restoreAll` (every restore) | Guarded only through the stores | Also guarded at the repository |
| Migrations, invoice snapshot backfill, `ensureBusinessCode` (lazy, inside a read), backup log and state rows | Not business-data edits | Deliberately not guarded, so startup and viewing keep working |

A test lists every method of each SQLite business repository and fails if any method is neither a known read nor a guarded write. New write methods can't be left unguarded by accident.

## 3. Account deletion (manual, by email)

**Where:** Settings → Account → **Delete Account**. It is shown to guests, Free users and paid users.

**Flow:**

1. The user taps Delete Account. A dialog in the Help & Support style explains:
   - deletion is handled by support, and the request is sent by email;
   - an active subscription is reviewed, and its renewal is cancelled if needed;
   - invoices and data on the phone are not deleted;
   - Google Drive backups are not deleted;
   - the account is not deleted until support confirms.
2. **Cancel** closes the dialog and does nothing else.
3. **Request Account Deletion** opens the email app through the shared Help & Support `mailto:` helper (`components/help/supportEmail.ts`). It goes to the same `METRIQO_SUPPORT_EMAIL` address.
   - Subject: `Metriqo Account Deletion Request`
   - Body: the deletion request; the Google account email, or "Not signed in on this device"; the plan shown in the app; an account reference (the RevenueCat App User ID); the app version; a request to review and cancel subscription renewal; and statements that local data and Drive backups are handled separately and that deletion isn't complete until support confirms.
4. After the email app opens, the app says: *"Your request is sent only when you send the email. Your account is not deleted until Metriqo support confirms it."*
5. If no email app opens, an error gives the support address and subject to write to by hand, and the dialog stays open showing the address.
6. If no support address is configured in the build, the user is told to contact Metriqo through the developer email on the Google Play listing. A request with no recipient would go nowhere, so none is opened.

Help & Support's own behaviour is unchanged: it opens the same `mailto:` URL with the same error toast, and its existing tests pass unchanged.

### What the app deletes or changes

| Item | Deleted or changed by the request? |
|---|---|
| Metriqo account / RevenueCat customer | No. Support handles it manually. |
| Subscription, entitlements, RevenueCat state | No. There is no local downgrade, no cancellation, and no record deletion. |
| Sign-in state | No. The user stays signed in. |
| Local invoices and business data | No |
| Google Drive backups | No |

Only an email draft is created, and the user sends it.

### Support runbook (manual)

1. Find the customer in RevenueCat using the **Account reference** (App User ID) from the email.
2. If the subscription is active, cancel the renewal. Google Play subscriptions are cancelled in Play Console (Order management), or revoked or refunded through RevenueCat if that's the policy. Don't tell the user it is cancelled until it is.
3. Delete the RevenueCat customer (dashboard, or `DELETE /v1/subscribers/{app_user_id}`).
4. Reply to confirm. Tell the user that local data and Drive backups stay until they delete them: Android "Clear storage" or uninstall for local data, and Backup & Restore or Google Drive for backups.
5. Note: the App User ID is derived from the Google account. If the same Google account signs in again later, RevenueCat creates a fresh, empty customer with the same ID.

## 4. Tests

| File | Tests |
|---|---|
| `data/account/__tests__/accountIsolation.test.ts` (new, real SQLite) | A creates data; A signs out; B is refused and every write is rejected; restart keeps isolation; A signs back in and can write; purchase gate after restart; guest mode across restarts; a guest's data goes to the first account; existing install upgrade |
| `data/guard/__tests__/businessWriteGuards.test.ts` (new) | Method coverage of all 7 SQLite repositories; refusal is a rejected promise and the repository is never called; reads work; profile, settings, type, unit, numbering and card writes are refused; writes are allowed when writable; the lock follows live; `this` binding |
| `state/__tests__/backupReadOnly.test.ts` (new) | File and Drive restore refused; backup deletion refused; cloud restore refused; direct `restoreAll` refused; restore works when writable |
| `domain/identity/__tests__/accountOwnership.test.ts` (new) | Owner rules, email masking, refusal message and toast, `IdentityService` backstop, hint kept after Sign Out |
| `domain/account/__tests__/accountDeletion.test.ts` (new) | Subject and body for a paid signed-in user and a Free signed-out user |
| `components/help/__tests__/supportEmail.test.ts` (new) | Help & Support URL is byte-identical; body encoding; opened or failed |
| `components/account/__tests__/DeleteAccountModal.test.tsx` (new) | Content; Cancel has no side effects; prefilled email; Free user; email failure; no support address; reference lookup failure |
| `screens/settings/__tests__/AccountScreen.test.tsx` | +5: owner hint; action shown to guests and signed-in users; Cancel changes nothing; request leaves sign-in and subscription state untouched |
| `data/account/__tests__/AccountService.test.ts` | The switch-confirmation tests now test refusal; the owner signs back in after a refusal; the first account claims guest data; refusal at the purchase gate |
| `businessDataIntegrity.test.ts`, `accountStore.test.ts` | Updated for the removed confirmation callback. The integrity test now checks the refused account. |

Results: `npx tsc --noEmit` passes. `npx jest` passes 334 suites and 2,221 tests with 0 failures (previously 327 suites and 2,172 tests). `npx expo export --platform android` bundles.

## 5. Still needed before release

- **Set `METRIQO_SUPPORT_EMAIL` in the EAS build environment.** Without it, Delete Account can't send a request, and Help & Support opens with no recipient.
- **Google Play "Delete account URL".** Play's account-deletion policy also requires a web page or form where users can request deletion without the app. Publish one (it can describe this same email process) and add it in Play Console → App content → Data safety.
- **Data safety form:** declare account deletion by request, and that local data stays on the device.
- **Device tests:**
  - two real Google accounts (sign out A, try B, sign in A again);
  - Delete Account with Gmail installed, and with no email app;
  - upgrading from the current Play build with existing data (the column migration);
  - cloud backup restore and backup deletion while signed out.
- Write down the support runbook above in the team's support process.

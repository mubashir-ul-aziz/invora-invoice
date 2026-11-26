# Google Sign-In: implementation report

**Date:** 2026-11-25
**Branch:** `dev` (uncommitted working tree)
**Status:** Implemented and covered by automated tests. It has not been tested on a device yet, and it needs the Google Cloud setup in section 7 before sign-in works in a build.

This work implements phases 3B and 3C of `METRIQO_AUTH_REVENUECAT_AUDIT.md`. It uses native Google Sign-In with no backend, and the App User ID formula from section 7.2 of that audit. It builds on the Phase 3A RevenueCat identity code that was already in place (`identifyUser`, `clearIdentity`, `getAppUserID`, the freshness guard, and listener epochs) and does not add a second identity system.

## 1. Summary

| Requirement | Result |
|---|---|
| Native Google Sign-In, identity from `sub` (not email) | `GoogleAuthService` uses `@react-native-google-signin/google-signin` 17.0.0. The identity is `user.id`, which is Google's `sub`, cross-checked against the ID token's `sub`. |
| Stable RevenueCat App User ID | `SHA-256("metriqo-rc-v1:" + sub)`, lowercase hex. It is fixed by a test vector, gives the same result on every install and device, and never uses a random UUID. |
| Guests use the app without signing in | Unchanged. A guest is never logged in to RevenueCat. |
| Sign in before any paid purchase | One gate, in `subscriptionStore`, covers every plan card, the RevenueCat paywall, and Restore. |
| Cancelled or failed sign-in never purchases | Tested at the service, store, and screen level. |
| Successful sign-in continues the selected purchase | The same `purchase(plan, period)` call carries on after the gate clears. |
| Profile icon and dropdown in the header | `ProfileMenuButton` appears in `AppHeader` on every screen. It updates as soon as the account changes. |
| Sign Out keeps all business data | Verified against real SQLite: the full contents of every business table are compared, not just row counts. |
| Read-only after Sign Out | Enforced in every business store, plus a screen gate on editor screens and guards on destructive actions. |
| No backend, no Firebase, no Supabase, no secret keys | Confirmed. The only new value is the public OAuth Web client ID. |
| TypeScript and the full test suite | `tsc --noEmit` passes. Jest passes 327 suites and 2,172 tests. |

## 2. Files

### Created

| File | Purpose |
|---|---|
| `src/domain/identity/appUserId.ts` | Derives the App User ID from `sub` (pure, with the hash function injected). Validates `sub`. |
| `src/domain/identity/accountAccess.ts` | Rules for `isSignedIn`, `isBusinessReadOnly`, and `isAccountSwitch`. |
| `src/data/auth/AuthService.ts` | **AuthService** interface, result types, and `FakeAuthService` for tests. |
| `src/data/auth/GoogleAuthService.ts` | Native Google Sign-In implementation. Loads the module lazily, maps error codes, and never logs tokens. |
| `src/data/account/AccountService.ts` | **AccountService**: sign-in, sign-out, refusing accounts other than the data owner, and the purchase gate. It has no access to business repositories. |
| `src/state/accountStore.ts` | UI state: signed in, read-only, profile, busy. Registers the read-only lock source. |
| `src/state/businessWriteGuard.ts` | `assertBusinessWritable()`, `ReadOnlyModeError`, and the lock source. Writable by default. |
| `src/components/account/ProfileMenuButton.tsx` | The header profile icon and its dropdown. |
| `src/components/account/ReadOnlyGate.tsx` | `withReadOnlyGate()` and the `ReadOnlyNotice` card shown on editor screens. |
| `src/components/account/guardBusinessWrite.ts` | Action guard: shows a toast and blocks while read-only. |
| `src/components/account/useAccountActions.ts` | Shared Sign In / Sign Out handlers, including the confirmation dialog. |
| `src/components/account/accountMessages.ts` | User-facing wording for sign-in and sign-out outcomes. |
| `src/lib/testing/nodeSha256.ts` | Jest-only SHA-256 implementation. |
| Tests | `src/domain/identity/__tests__/appUserId.test.ts`, `accountAccess.test.ts`, `src/data/auth/__tests__/GoogleAuthService.test.ts`, `src/data/account/__tests__/AccountService.test.ts`, `src/state/__tests__/accountStore.test.ts`, `src/state/__tests__/readOnlyMode.test.ts`, `src/components/account/__tests__/ProfileMenuButton.test.tsx`, `ReadOnlyGate.test.tsx` |

### Modified

| File | Change |
|---|---|
| `package.json`, `package-lock.json` | Adds `@react-native-google-signin/google-signin@^17.0.0`. |
| `app.config.js` | Adds the Google Sign-In config plugin only when `GOOGLE_IOS_URL_SCHEME` is set (iOS). Android needs no plugin. |
| `.env.example` | Adds `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, and optionally `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `GOOGLE_IOS_URL_SCHEME`. This file also had an uncommitted edit from before this work. |
| `App.tsx` | Loads the account state before the first screen renders, so read-only mode is known before anything can be edited. |
| `src/data/container.ts` | Wires `getAuthService()` and `getAccountService()`, and gives `IdentityService` the `expo-crypto` SHA-256 function. |
| `src/data/identity/IdentityService.ts` | Adds `linkGoogleAccount`, `unlinkGoogleAccount`, `getRevenueCatAppUserId`, and `appUserIdForSubject`. First-launch row creation is now single-flight. |
| `src/domain/identity/types.ts` | Adds `GoogleProfile` and updates the documented meaning of `googleUserId` after Sign Out. |
| `src/data/subscription/SubscriptionService.ts` | Types only: adds `sign_in_cancelled` and `sign_in_failed` to the purchase, paywall, and restore outcomes. There are no logic changes. |
| `src/state/subscriptionStore.ts` | Re-identifies a signed-in account with RevenueCat at startup, before the first sync. Runs the sign-in gate before purchase, paywall, and restore. |
| `src/state/useSubscription.ts` | `guardInvoiceCreation` checks read-only mode first. Plan limits are checked separately and are unchanged. |
| `src/state/{invoice,customer,item,payment,businessProfile,invoiceSettings,invoiceType,customUnits,businessCard,backup}Store.ts` | Each write calls `assertBusinessWritable()` first. |
| `src/components/shared/AppHeader.tsx` | Adds the profile icon at the top right. |
| `src/navigation/RootNavigator.tsx` | Wraps the 14 editor screens in `withReadOnlyGate`. |
| `src/screens/settings/AccountScreen.tsx` | Replaces the "no account yet" placeholder and the fake Log out with a real Account card and Sign Out. |
| `src/screens/subscription/outcomeMessages.ts` | Adds messages for the new outcomes. Each one tells the user that nothing was charged. |
| `src/screens/backup/BackupScreen.tsx`, `InvoiceDetailScreen.tsx`, `CustomerListScreen.tsx`, `ItemListScreen.tsx` | Block Delete, Cancel, and Restore before the confirmation dialog while read-only. |
| Existing tests | Purchase tests now inject a signed-in gate. The Account screen test is rewritten. `freeAccess.test.ts` allows the read-only gate on `RecordPayment`. |

**Not changed:** the database schema and migrations, invoice calculations, PDF generation, pricing methods, plan prices and limits, Google Drive backup code, and the RevenueCat adapter.

## 3. Authentication flow

```
Tap "Sign In with Google" (header menu, Account screen, read-only notice, or the purchase gate)
  → AuthService.signIn()                    native account chooser; returns { sub, email, name } or cancelled/failed
  → (not the account that owns this device's data?) refused: "Different Google account", nothing changes (see ACCOUNT_ISOLATION_AND_DELETION_REPORT.md)
  → IdentityService.appUserIdForSubject(sub) SHA-256("metriqo-rc-v1:" + sub)
  → IdentityService.linkGoogleAccount()      updates the single user_identity row in place
  → SubscriptionService.identifyUser(id)     Purchases.logIn(id); a no-op if the SDK is already on it
  → snapshot refreshed from RevenueCat       the plan comes only from RevenueCat, never from the sign-in itself
```

**Session:** Metriqo stores no tokens. "Signed in" means the `user_identity` row has `accountType = 'registered'`. After a restart, the app knows who is signed in without a network connection. At startup, `subscriptionStore.init()` re-identifies that account before the first sync, which does nothing when the SDK is already on the right ID.

**Error handling:**

| Situation | Behaviour |
|---|---|
| Cancelled | Nothing changes. |
| No connection, Play services missing, `DEVELOPER_ERROR` (10), or sign-in already open | The user sees a message. Development builds also show the reason. |
| ID token `sub` does not match `user.id` | Sign-in is rejected. |
| Google sign-in works, but RevenueCat cannot be reached | The user is signed in locally. `identifyUser` is retried when the connection returns. Purchases stay blocked until RevenueCat is on the account's ID. |

## 4. RevenueCat identity flow

| Event | RevenueCat call | Result |
|---|---|---|
| Guest (never signed in) | none | The SDK keeps its anonymous ID. This is unchanged. |
| Sign in | `logIn(sha256id)` | Coming from an anonymous ID, RevenueCat merges that ID's purchases into the account. The account's plan loads immediately. |
| App start while signed in | `logIn(sha256id)` only if the SDK is on a different ID | Runs before the startup sync. |
| Reinstall, or a new device | `logIn(sha256id)` after sign-in | The same ID gives back the same subscription. No Restore is needed (tested). |
| Restore while signed in | `restorePurchases()` under the account ID | Works on any device for the same Google account (tested). |
| Sign Out | `logOut()` | The SDK gets a fresh anonymous ID, and the snapshot is re-read and shows Free. If the device is offline or RevenueCat refuses, nothing changes and the user stays signed in. |
| Install that bought under a legacy identified UUID | `logIn` does not merge between two identified IDs | Sign-in reports `previousPlanNotCarried`, and the user is told to use Restore Purchases, which moves the subscription with the "Transfer" behavior (tested). |

**Stale data protection** comes from existing Phase 3A code, now covered by tests that include a signed-in account:

- An SDK offline-cache answer (old `requestDate`) can never replace a verified paid plan for the same ID.
- Cached plans are keyed to the App User ID.
- Listener updates that arrive during an identity switch are dropped.

**Purchase gate placement:** `subscriptionStore.purchase`, `presentPaywall`, and `restore` all call `purchaseGate()` first. That is the only place purchases start, so every paid plan and the paywall follow the same rule. The gate is skipped only when RevenueCat is unavailable in the build. In that case no purchase can start anyway, and the user sees "Purchases unavailable" instead of an unnecessary sign-in prompt.

**Why Restore is also gated:** with RevenueCat's recommended "Transfer to new App User ID" behavior, a signed-out user who taps Restore would move the subscription off their Google account and onto an anonymous ID.

## 5. Sign-out and read-only mode

### What Sign Out does

1. Asks for confirmation: "Nothing is deleted: your invoices, customers, items and business profile stay on this device…"
2. `SubscriptionService.clearIdentity()` calls RevenueCat `logOut()`.
3. `IdentityService.unlinkGoogleAccount()` sets the row back to guest and clears the email and name. It keeps `googleUserId` as the marker for the last account used on this device.
4. `GoogleSignin.signOut()` is called on a best-effort basis, so the account chooser appears next time.

### What Sign Out never does

- `AccountService` has no reference to any business repository, the database client, or backup code. An audit of its imports confirms this.
- The only rows that sign-in and sign-out write are the singleton `user_identity` row and `subscription_state` cache row.
- It does not delete or clear tables, reset invoice numbering, change or delete Google Drive backups, restore or import automatically, or create a business profile or any other record.

### Read-only rule

`isBusinessReadOnly = !signedIn && googleUserId != null`, meaning an account was used on this device and nobody is signed in now. A guest who never signed in is never read-only. This rule is separate from the Free plan's invoice limits, which still apply on their own.

### Enforcement

| Layer | What it does |
|---|---|
| Stores (authoritative) | `assertBusinessWritable()` runs first in every create, update, cancel, delete, and save for invoices, customers, items, payments, the business profile, the business card, invoice settings, invoice type, custom units, and backup restore. It throws `ReadOnlyModeError` before any repository call. |
| Screens | These 14 editor screens show a read-only notice with Sign In and Go back: New/Edit Invoice, Line Item, Review, New/Edit Customer, New/Edit Item, Record/Edit Payment, Edit Business (both routes), Invoice Settings, Invoice Type, and Custom Invoice Type. Signing in brings the screen back immediately. |
| Actions | New Invoice and Duplicate (through `guardInvoiceCreation`), Delete Invoice, Cancel Invoice, Delete Customer, Delete Item, and backup Import/Restore all show a toast and stop before the confirmation dialog. |
| Header | Shows an amber badge on the profile icon. The menu says "Your data is read-only. Sign in to make changes." |
| Viewing | Lists, details, PDF preview and share, history, and the dashboard keep working. |

Signing in again with the same account removes the lock and brings back the plan. Signing in with a different account is refused: only the account that owns this device's data can sign in (superseded, see `ACCOUNT_ISOLATION_AND_DELETION_REPORT.md`).

## 6. Tests

Final run: `npx tsc --noEmit` passes. `npx jest` passes 327 suites and 2,172 tests with 0 failures. The baseline before this work was 319 suites and 2,040 tests; the existing tests that failed after the change were all intended behaviour changes and were updated.

The Android JS bundle (`npx expo export --platform android`) builds with the new package.

| # | Requested check | How it was verified | Result |
|---|---|---|---|
| 1 | Guest/Free use without signing in | `accountAccess.test` (a guest is never read-only); `subscriptionStore.test` (a guest is never logged in to RevenueCat); `ReadOnlyGate.test` (a guest edits normally); `readOnlyMode.test` (writable by default); all existing invoice, customer, and item suites pass unchanged | Pass |
| 2 | Profile dropdown while signed out | `ProfileMenuButton.test`: "Sign In with Google" shown, Sign Out hidden, tapping starts sign-in | Pass |
| 3 | Google Sign-In succeeds | `GoogleAuthService.test` (mocked native module: `sub`, email, name, configure, Play services); `AccountService.test` (identity linked in place, `logIn` with the derived ID) | Pass (mocked; device test pending) |
| 4 | Profile dropdown while signed in | `ProfileMenuButton.test`: name and email shown, Sign Out shown, Sign In hidden, updates live while open | Pass |
| 5 | Sign out | `AccountService.test`, `accountStore.test`: `logOut`, anonymous ID, Free, marker kept; refused offline and on RevenueCat error | Pass |
| 6 | Sign-out leaves SQLite business data unchanged | `businessDataIntegrity.test` on real SQLite (`node:sqlite`) with the app schema: sign-in, purchase, sign-out, sign-in, account switch, comparing every column of every business table, with 1 identity row and 1 subscription row | Pass |
| 7 | Records become read-only after sign-out | `accountStore.test`, `ReadOnlyGate.test`, `ProfileMenuButton.test` (badge and status) | Pass |
| 8 | Signed-out user cannot create, edit, or delete | `readOnlyMode.test`: 14 write attempts across invoices, customers, items, payments, and the business profile all throw `ReadOnlyModeError`, the repository snapshot (including the next invoice number) is unchanged after each, viewing still works, and signing in brings editing back | Pass |
| 9 | Signed-out user choosing a paid plan must sign in first | `PricingScreen.test` (Starter, Business, Pro, and Unlimited each go through the gate); `AccountService.test` (gate opens sign-in) | Pass |
| 10 | Cancelling sign-in does not purchase | `PricingScreen.test`, `subscriptionStore.test`, `AccountService.test` (store purchase and paywall never called; "You have not been charged") | Pass |
| 11 | Successful sign-in continues the selected purchase | `subscriptionStore.test`: gate signs in, then `pro_yearly` is bought under the Google account's App User ID | Pass |
| 12 | Same Google account gives the same App User ID after reinstall and on another device | `appUserId.test` (fixed vector, deterministic); `IdentityService.test` (independent of the random local UUID); `AccountService.test` (reinstall and second device both `logIn` with the same ID and get the plan back) | Pass |
| 13 | Restore and account switching | `AccountService.test`: Restore on a second device; legacy UUID install moved by Restore; switch confirm and decline; a different account does not get the plan. `subscriptionStore.test`: Restore requires sign-in. | Pass |
| 14 | TypeScript and the full suite | See the final run above | Pass |

**Not run:** `npm run qa:typecheck`, `qa:db`, and `qa:e2e` could not run because the `qa/` folder is not present in this checkout. Nothing was tested on a device or emulator, because there is no Android SDK or emulator here. See the device checklist in section 8.

## 7. Manual setup still required

### Google Cloud Console (same project for all clients)

1. Set up the **OAuth consent screen**. The `openid`, `email`, and `profile` scopes are non-sensitive and need no verification. Add the app name, support email, and privacy-policy URL.
2. Create an **OAuth client of type "Web application"**. Its client ID becomes `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. It is public, not a secret, and needs no redirect URIs.
3. Create **OAuth clients of type "Android"** for package `com.metriqo.invoice`, one for each signing certificate SHA-1:
   - **EAS / upload key:** `eas credentials -p android`, then the build profile, then copy the SHA-1.
   - **Google Play App Signing key:** in Play Console, Test and release, then App integrity, then App signing key certificate, then SHA-1. Without this one, Play-installed builds fail with `DEVELOPER_ERROR (10)`.
   - **Local debug keystore** (optional, for local `expo run:android`): `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`.
4. **iOS (optional, not launched):** create an iOS client for `com.metriqo.invoice`. Set `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and `GOOGLE_IOS_URL_SCHEME`, which is the reversed client ID `com.googleusercontent.apps.…`.

### Environment variables

| Where | Action |
|---|---|
| Local `.env` | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=…apps.googleusercontent.com` |
| EAS | `eas env:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value … --environment development --environment preview --environment production --visibility plaintext`. Also confirm that `EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY` exists in EAS, which is an open item from the audit. |

Without the Web client ID, sign-in shows "Google Sign-In isn't available in this version of the app". That means nobody can purchase, by design, because purchasing requires sign-in. Guest and Free use keep working.

### Build

The change adds a native module, so a **new EAS development build and a new release build are required**. Expo Go and web cannot sign in; they report "not available" instead of crashing.

### RevenueCat dashboard

Keep **Project settings → General → Restore behavior** set to **"Transfer to new App User ID"**. Legacy paying installs depend on it to move their subscription onto their Google account.

### Google Play policy

Because accounts can now be created, Google Play's account-deletion policy applies. It requires an in-app deletion path and a public web page for deletion requests. Neither exists yet; see section 9. Also update the **Data safety** form, which now collects email and name for account management, and the privacy policy.

## 8. Device test checklist

Use a Play licence tester and the internal-testing track. The Test Store has no Play receipt.

1. Fresh install: use the app as a guest, and create an invoice, a customer, and an item.
2. Open the profile menu: it shows "Sign In with Google". Sign in, then open the menu again: it shows your name and email, and Sign Out.
3. Sign out and open the menu: it shows the read-only status. Opening New Invoice, an edit screen, or Delete is blocked, and all records are still visible.
4. As a guest on a second fresh install, tap Starter, then cancel the account chooser: no Play sheet appears. Tap again and sign in: the Play sheet opens for Starter.
5. Buy, uninstall, reinstall, and sign in with the same account: the plan returns without tapping Restore.
6. Sign in with the same account on a second phone: same plan. Restore Purchases works there.
7. Sign out, then sign in with a different account: it is refused with "Different Google account", and the data stays read-only.
8. Turn on airplane mode and tap Sign Out: "Connect to the internet to sign out", and you are still signed in.

## 9. Known limitations and risks

| # | Item | Notes |
|---|---|---|
| 1 | **Not yet run on a device.** | The native SDK, Play services, and real RevenueCat aliasing are covered only by mocks and fakes. Run section 8 before release. |
| 2 | **No server-side token verification.** | There is no backend, so the ID token is only cross-checked on the device. This matches the audit's security note: the protection is an unguessable App User ID, and RevenueCat's public-key `logIn` is not authenticated with any option. A future backend should verify the ID token and accept the same `metriqo-rc-v1` ID as the account's external ID. |
| 3 | **The App User ID formula must never change after release.** | Changing the prefix or hash would move every subscriber to an empty customer. A test vector in `appUserId.test.ts` enforces this. |
| 4 | **Business data belongs to the device, not the account.** | Superseded: a different Google account is now refused on a phone whose data belongs to another account (see `ACCOUNT_ISOLATION_AND_DELETION_REPORT.md`). Data is still not synced per account. |
| 5 | **Account deletion is not implemented.** | This is needed for the Google Play policy above. Without a backend, deletion means signing out and clearing the identity row, plus a support request to delete the RevenueCat customer. Automating it needs a small server function, because the RevenueCat secret key cannot ship in the app. |
| 6 | **Restore now needs sign-in.** | A guest from an earlier build who paid anonymously must sign in before restoring. This moves the subscription onto their Google account permanently, which is intended. |
| 7 | **Sign Out needs a connection.** | This guarantees a paid plan cannot remain on a signed-out device. The user is told to connect and stays signed in until then. |
| 8 | **A read-only user is still read-only offline.** | Signing in needs Google, which needs a connection. |
| 9 | **The read-only gate is client-side.** | It sits in the stores, which every UI write goes through. Code that calls a repository directly from outside the stores would bypass it. None exists today. Repository-level enforcement was not added, because backup restore and migrations use those repositories by design. |
| 10 | **Unrelated: Expo reports outdated patch versions.** | `npx expo install --check` lists older patch versions of `expo-build-properties`, `expo-constants`, `expo-dev-client`, `expo-image-picker`, `expo-sharing`, and `expo-sqlite`. These were not changed in this work. |

## 10. Future backend compatibility

The responsibilities are split so that a backend can be added without rewriting the flows:

| Service | Responsibility | With a backend |
|---|---|---|
| **AuthService** | Google authentication | A backend implementation would exchange the Google ID token for a server session. The interface is unchanged. |
| **IdentityService** | Device identity row and App User ID | The backend accepts the same `sha256("metriqo-rc-v1:" + sub)` value as the external ID. Existing subscribers keep working. |
| **SubscriptionService** | RevenueCat, unchanged | No change. |
| **AccountService** | Orchestration: sign-in, sign-out, purchase gate | Server calls, such as account deletion, are added here. |

Screens and stores depend only on `accountStore` and `subscriptionStore`.

# Metriqo account system and RevenueCat restore audit

**Date:** 2026-11-10
**Status:** Phases 1 and 2 complete. Awaiting approval. No application code was changed.
**Line references:** the current working tree on `dev`, which has 63 uncommitted changes.
**Baseline:** `tsc --noEmit` passes. Jest passes, 207 suites and 1,414 tests.

## 1. Summary

The subscription is attached to an ID that does not survive a reinstall.

Metriqo generates a random UUID on first launch, stores it in SQLite, and logs in to RevenueCat with it. Uninstalling deletes SQLite, so the reinstalled app generates a new UUID and logs in as a brand-new, empty RevenueCat customer. RevenueCat is correct that the old customer is active. Metriqo is correctly reporting that the new customer is not. Nothing links the two.

A login whose ID is derived from the Google account fixes this, because that ID is the same after every reinstall.

### What could not be verified

| Not verified | Why it matters | How to check |
|---|---|---|
| The bug on a real device | No device or emulator here. The cause comes from code tracing plus RevenueCat documentation and SDK source. | Section 9, scenario 6 |
| The dashboard "Restore behavior" setting | Decides whether Restore can move a subscription between IDs. | RevenueCat, Project Settings, General |
| Which store the failing test used | Test Store purchases have no Google Play receipt to re-sync (section 3.3). | Was the build a dev build (`test_` key) or Play (`goog_` key)? |
| Whether EAS has `EXPO_PUBLIC_REVENUECAT_GOOGLE_API_KEY` | It is in local `.env`, which is git-ignored, and not in `eas.json`. Without it, a release build always runs as Free. | `eas env:list`, as the project owner |
| Compatibility of the proposed Google package with Expo 57 / RN 0.86 | Confirmed only at install time. | Phase 3B |

## 2. Subscription lifecycle as built

| Stage | What happens | Where | Result |
|---|---|---|---|
| First launch | Random UUID created and saved in SQLite `user_identity` | `src/data/identity/IdentityService.ts:21-38`, `src/data/container.ts:475` | Per-install ID |
| Startup | SDK configured with no user ID, then `logIn(uuid)` | `src/data/subscription/ReactNativePurchasesAdapter.ts:192`, `src/state/subscriptionStore.ts:190-192` | Customer is the UUID |
| Purchase | `purchasePackage`, confirmed against CustomerInfo | `src/data/subscription/SubscriptionService.ts:469-562` | Correct. Subscription belongs to the UUID |
| App restart | SQLite and SDK both keep their state, signed cache is read, then refreshed | `SubscriptionService.ts:335-338`, `:388-410` | Correct |
| **Uninstall** | SQLite and the signing secret are deleted | Android | **UUID lost** |
| **Reinstall** | New UUID, `logIn(newUuid)`, empty customer, recorded as a verified Free | `subscriptionStore.ts:191-192`, `SubscriptionService.ts:702-703`, `src/domain/subscription/offlinePolicy.ts:52-53` | **Shows Free** |
| Manual Restore | `restorePurchases()` under the new UUID | `SubscriptionService.ts:592-617` | Depends on dashboard setting and store |

## 3. Root cause

### 3.1 Primary cause: the App User ID lives in the data that uninstall deletes

`src/data/db/schema.ts:482-486` says the ID lets a purchase "carry across a reinstall". It cannot, because it is stored in the database that is deleted.

`SubscriptionService.ts:680-688` describes aliasing correctly for a first install, but on a reinstall there is no earlier anonymous session holding the purchase.

### 3.2 Aggravating cause: Metriqo discards an identity Android restored

The `expo-secure-store` plugin (in `app.json`) applies Auto Backup rules that include shared preferences only (`node_modules/expo-secure-store/android/src/main/res/xml/secure_store_data_extraction_rules.xml`). SQLite is not backed up. RevenueCat documents that its SharedPreferences can come back through Google backups.

So when a backup exists, the SDK can return as the *old* customer, and Metriqo immediately calls `logIn(newUuid)`. RevenueCat documents that logging in from an identified user performs no merge. Metriqo moves off the paying customer on its own. Inferred from the docs and rules, not observed on a device.

### 3.3 Why RevenueCat's own sync does not reliably rescue it

The Android SDK posts active Play purchases that are missing from its local cache ([source](https://raw.githubusercontent.com/RevenueCat/purchases-android/main/purchases/src/main/kotlin/com/revenuecat/purchases/PostPendingTransactionsHelper.kt)). That can recover a Play subscription, depending on the restore setting. It does not help on the Test Store, and it is background behaviour that the restore documentation does not promise. It is not a design to depend on.

### 3.4 Why the tests did not catch it

`FakeRevenueCatAdapter.logIn` (`src/data/subscription/FakeRevenueCatAdapter.ts:187-197`) keeps the current entitlement when it sees a new ID. There is no concept of a new install. The test at `src/data/subscription/__tests__/SubscriptionService.test.ts:596` is labelled "the reinstall/upgrade migration path" but models an install that kept its entitlement.

### 3.5 Ruled out

| Area | Finding |
|---|---|
| Product to plan mapping | Correct, and handles Play's `id:basePlan` (`src/domain/subscription/plans.ts:230-242`). An unknown product becomes Starter, never Free (`src/domain/subscription/entitlementMapping.ts:88-91`). |
| Entitlement ID | One constant, `metriqo_premium` (`plans.ts:39`). The code matches the dashboard as recorded on 2026-10-01. Not re-checked today. |
| Expired and cancelled-but-active | Correct (`entitlementMapping.ts:102-140`). |
| Backup restore overwriting the plan | No. It excludes `subscription_state` and `user_identity` (`src/data/backup/SqliteBackupRepository.ts:87-89`). |

## 4. Other defects to fix in the same work

| # | Severity | Defect | Location | Effect |
|---|---|---|---|---|
| 1 | High | Any `applyCustomerInfo` overwrites the cache, including the SDK's stale offline answer. | `SubscriptionService.ts:426-437` | A stale Free can replace a verified paid plan. |
| 2 | High | Listener updates have no identity check, and the listener registers before `logIn`. | `SubscriptionService.ts:736-738`, `subscriptionStore.ts:175` | The previous identity's data can land during a switch. |
| 3 | High | "Already purchased" is reported as success while the app is Free. | `SubscriptionService.ts:583-586` | After a reinstall, re-buying says "You already have Starter" on a Free screen. |
| 4 | High | Restore has no receipt-conflict handling. | `SubscriptionService.ts:609-616` | Raw SDK error shown to the user. |
| 5 | Medium | Identity is skipped based on the SQLite value, not the SDK's real ID. | `SubscriptionService.ts:694-697` | SQLite and the SDK can disagree silently. Adapter has no `getAppUserID`. |
| 6 | Medium | Reconnecting refreshes but never retries a failed identify. | `SubscriptionService.ts:739-742` | A first launch offline stays unidentified until the next launch. |
| 7 | Medium | `resolved` is set before the first sync, and no state means "checking". | `subscriptionStore.ts:184`, `src/screens/settings/AccountScreen.tsx:94`, `src/screens/subscription/PricingScreen.tsx:258` | A paying user sees "Free" while loading, or if the first sync fails. |
| 8 | Medium | Stale paid plans show as "Free". | `PricingScreen.tsx:236-258` | The access rule is intended (3-day grace). The label is misleading. |
| 9 | Medium | The paywall and direct purchase are two entry points. | `PricingScreen.tsx:142`, `:223` | Both must share the sign-in gate. |
| 10 | Low | A failed `logOut` keeps the paid cache. | `SubscriptionService.ts:722-727` | Must be handled before Sign Out ships. `clearIdentity` currently has no callers outside tests. |

## 5. Reusable code

| Existing | Reuse |
|---|---|
| `user_identity` table and repository, with `googleUserId`, `email`, `displayName`, `accountType` | Already shaped for this. A guest upgrades in place. |
| `identifyUser` and `clearIdentity` | Become the login and logout path once corrected. |
| Signed cache, offline policy, `applyCustomerInfo`, listeners | Keep, adding identity and freshness guards. |
| `InvoiceLimitModal`, `useInvoiceLimitGuard` | Requirement 2 already exists. Add the sign-in step only. |
| `AccountScreen` | Replace the placeholder text (`:83-85`) and fake Log out (`:174-183`). |
| `expo-crypto` | Derives the App User ID. |

**Cannot be reused:** the Google Drive OAuth flow in `src/data/backup/googleDrive/ExpoGoogleDriveBackupService.ts`. It redirects to `metriqo://` (`:181`), and [Google's documentation](https://developers.google.com/identity/protocols/oauth2/native-app) says custom URI schemes are no longer supported on Android. `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` is also empty locally, and `IMPLEMENTATION_STATUS.md` records the flow as never tested on a device. **Google Drive backup probably fails on Android today.** This is separate work.

## 6. Business data

- Invoices, customers, items and business settings have no user ID column. They belong to the device.
- The only bulk delete is restoring a backup (`SqliteBackupRepository.ts:80-86`). Login, logout and subscription changes do not touch those tables, and the new code will not add any path that does.
- Signing in therefore preserves everything, with no migration.
- Because data is per device, a second account signing in on the same phone sees the same invoices. Metriqo will warn before switching accounts.
- Subscription restore and invoice restore stay separate. An account gives back the plan. Invoices come back only from a backup.
- The invoice usage counter is preserved across identity changes (`SubscriptionService.ts:432`).

## 7. Recommended architecture

### 7.1 Decision: native Google Sign-In, no backend

| | **Native Google, no backend (recommended)** | Firebase Auth | Supabase Auth |
|---|---|---|---|
| New dependencies | 1 | Firebase plus the same Google package | Supabase client plus the same Google package |
| Backend to run | None | Firebase project | Supabase project |
| Stable ID | Google `sub` | Firebase UID | Supabase UUID |
| Adds | Nothing further needed | Email login | Email login |

Firebase and Supabase both still need native Google sign-in to get the Google token, so they add to this option rather than replace it. Their real benefit is non-Google login, which an Android-only subscription app does not need: every Google Play subscriber already has a Google account.

**On security:** RevenueCat's public-key `logIn` is not authenticated by any of these options. The protection is an unguessable ID, and that is equally true with a backend.

### 7.2 Identity rules

- **Signed in:** App User ID = `SHA-256("metriqo-rc-v1:" + googleSub)`, as hex. Google says to identify users by [`sub`, not email](https://developers.google.com/identity/openid-connect/openid-connect). Hashing meets RevenueCat's non-guessable guidance and keeps Google's ID out of RevenueCat. This formula can never change after release.
- **Guest:** no `logIn` call. New guests stay RevenueCat-anonymous, and existing guests keep their current ID. This removes the code that discards a restored identity (3.2).
- **Sessions:** only the identity row is kept. No tokens are stored, and after sign-in the app needs no network to know who the user is.
- **Email:** kept on the device for display. Never sent to RevenueCat.

### 7.3 Flows

| Situation | Behaviour |
|---|---|
| Free user, normal use | No login, ever. |
| Limit reached | Existing modal, then Pricing. |
| Chooses a paid plan as a guest | Sign in first, then Google Play. |
| Paid user reinstalls | Prompted to sign in. `logIn` returns the subscription, no Restore needed. |
| Restore while signed in | `restorePurchases`, after a confirmation if it moves the subscription. |
| Restore as a guest | Sign-in prompt first, "Restore without account" available. |
| Existing paid guest signs in | `logIn` does not merge from an identified ID, so the app offers "Move my subscription to this account", then Restore. |
| Different Google account | Warn first. Must sign out first. Data stays on the phone. |
| Sign Out | `logOut`, then Free limits. Data untouched. Requires a connection, so a paid cache cannot linger. |
| Lost Google account | Recovery: sign in with another Google account on the device with the paying Play account, then Restore. Support can also transfer in the RevenueCat dashboard. |

**RevenueCat calls never run automatically in a way that moves purchases.** Restore always comes from a user tap, as [RevenueCat advises](https://www.revenuecat.com/docs/getting-started/restoring-purchases).

### 7.4 Plan display

Add a sync state: `checking`, `verified`, `offline`, `error`.

- No cached plan and no answer yet shows "Checking your plan…", not "Free".
- Access limits stay as they are. Free limits apply until RevenueCat confirms a plan, so paid access is never granted from an unverified value.
- The cached plan is honoured only if it is signed and recorded under the current identity.
- A stale SDK answer can never replace a verified paid record.

### 7.5 Setup required from you

| Where | Action |
|---|---|
| **RevenueCat** | Keep Restore behavior on **"Transfer to new App User ID"** ([docs](https://www.revenuecat.com/docs/projects/restore-behavior)). "Keep with original" and "Transfer if there are no active subscriptions" would block existing subscribers from moving to accounts. |
| **Google Cloud** | Create an OAuth consent screen, a Web client (its ID is public), and Android clients for `com.metriqo.invoice` with **both** the EAS upload SHA-1 and the Play App Signing SHA-1. |
| **Environment** | Add `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` locally and in EAS. No secrets are needed. |
| **Native build** | One new EAS build. Expo Go cannot run this. |
| **Google Play** | Accounts [trigger the deletion policy](https://support.google.com/googleplay/android-developer/answer/13327111): an in-app "Delete account" path **and** a public web page to request deletion. Update the Data safety form and privacy policy. |

With no backend, account deletion means signing out and clearing the identity locally, then a support request to delete the RevenueCat customer. Automating that later needs a small server function, because RevenueCat's secret key cannot ship in the app. Deletion will not remove invoices unless the user separately asks, and the wording will say so.

## 8. Implementation plan (after approval)

| Phase | Scope | Depends on setup? |
|---|---|---|
| 3A | Sync fixes: defects 1 to 8, `getAppUserID`, make the fake adapter model installs and identities | No |
| 3B | Add package, `AuthService`, identity update, one SQLite column for the derived ID | Google Cloud |
| 3C | Sign-in gate on Pricing and paywall, real Account screen, Sign Out, Delete account | 3B |
| 3D | Migration of existing paid guests, account-switch warnings | 3C |
| 4 | Full tests, `tsc`, invoice regression, device matrix | Play test track |

3A can ship alone. It removes the false Free states but does not by itself make reinstalls automatic.

## 9. Test plan

"Auto" means a Jest test against the improved fake. "Device" means a real Play test account.

| # | Scenario | Auto | Device |
|---|---|---|---|
| 1 | New Free user without login | Yes | Yes |
| 2 | Free user reaches 5 invoices | Yes (already covered) | Yes |
| 3 | Free user creates an account, data intact | Yes | Yes |
| 4 | Purchase each of Starter, Business, Pro, Unlimited | Yes | One per tier |
| 5 | Close and reopen | Yes | Yes |
| 6 | Paid user uninstalls and reinstalls | Yes | **Required** |
| 7 | Signs in to the same account | Yes | **Required** |
| 8 | Subscription restored without a manual Restore | Yes | **Required** |
| 9 | Subscription expires | Yes | Yes (Test Store monthly lapses after about 25 minutes) |
| 10 | Changes account, warning shown, data intact | Yes | Yes |
| 11 | Offline and back online, including no cache after reinstall | Yes | Yes |
| 12 | Existing anonymous paid customer restores | Yes | **Required**, including the receipt move |
| 13 | Login and logout do not delete business data | Yes, table counts before and after | Yes |

Real SDK behaviour and Google Sign-In can only be proven on a device. Scenarios 6, 7, 8 and 12 need a Play license tester with a real receipt, because the Test Store has no Play receipt.

## 10. Decisions needed

1. Approve **native Google Sign-In with no backend**?
2. Should sign-in be **required** before new purchases (recommended) or skippable? If skippable, those buyers can still hit this bug and depend on Restore.
3. What **support email or URL** should the account-deletion page use?
4. Should the 63 uncommitted changes be **committed first**, so this work is reviewable on its own?

Also useful: the Restore behavior setting, and which store the failing test used.

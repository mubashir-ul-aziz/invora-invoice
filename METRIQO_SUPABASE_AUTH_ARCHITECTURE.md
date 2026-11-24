# Metriqo accounts: Supabase Auth + RevenueCat + SQLite

**Date:** 2026-11-24
**Status:** Analysis and recommendation only. No application code, packages, schema or dashboard settings were changed.
**Code baseline:** `dev` at `ebdbbe1`. Phase 3A of the earlier audit (`71d6c72`) is already merged.
**Supersedes:** section 7.1 ("native Google Sign-In") of `METRIQO_AUTH_REVENUECAT_AUDIT.md`. Sections 2 to 6 of that audit are still accurate background.

## How to read the labels

| Label | Meaning |
|---|---|
| **Verified** | Read in this repo, with a file reference |
| **[Docs]** | From the vendor's current documentation (sources at the end) |
| **[Verify]** | Outside fact that must be re-checked before relying on it (pricing, dashboard defaults, exact SDK behaviour) |
| **[Device]** | Can only be proven on a real Android device with a Play license tester |

---

## 1. Bottom line

**Supabase Auth is the right choice for these requirements.** Build it, with three conditions:

1. **Use a custom SMTP provider from day one.** Supabase's built-in email sender only delivers to your own team's addresses, at about 2 emails per hour. Without SMTP, real users never get the verification or reset email. **[Docs]**
2. **Use 6-digit email codes, not email links**, for sign-up verification and password reset. This removes all deep-link and App Links setup, and it works when the user opens the email on a laptop.
3. **Use the Supabase user UUID directly as the RevenueCat App User ID**, and store the signed-in account in the existing `user_identity` SQLite row. Then subscription state never depends on Supabase being reachable at app start.

It needs **no backend server and no backend repository**. You run a hosted Supabase project, configured in its dashboard. One small SQL function (for account deletion) lives in a `supabase/` folder in this repo for version control.

**Why this replaces the earlier Google Sign-In recommendation:** that recommendation assumed every subscriber has a Google account, so Google login alone was enough. Your new requirement is **any email address**. Google Sign-In can't do that, and Supabase also gives you the Postgres database your future backend needs.

---

## 2. What the codebase already gives us (verified)

| Area | Current state | Consequence for this design |
|---|---|---|
| Guest identity | Random `local_user_id` in SQLite `user_identity` ([IdentityService.ts](src/data/identity/IdentityService.ts)). Since Phase 3A it is **no longer passed to RevenueCat**: guests stay RevenueCat-anonymous ([subscriptionStore.ts:186-194](src/state/subscriptionStore.ts#L186-L194)). | Free users already work with no login. Nothing to change for them. |
| RevenueCat login | `identifyUser(id)` and `clearIdentity()` exist, decide from the SDK's real App User ID, and drop listener updates during a switch ([SubscriptionService.ts:783-854](src/data/subscription/SubscriptionService.ts#L783-L854)). **Nothing calls them yet.** | These become the sign-in and sign-out path. |
| Stale Free protection | A non-fresh answer can't replace a verified paid plan ([SubscriptionService.ts:505-510](src/data/subscription/SubscriptionService.ts#L505-L510)). The cache only counts under the App User ID it was verified for ([:397-408](src/data/subscription/SubscriptionService.ts#L397-L408)). | Your requirement "prevent stale Free overwriting paid" is **already met**. Keep it. |
| Restore | Runs only from a tap. It asks for confirmation when it may move a subscription ([confirmRestore.ts](src/components/subscription/confirmRestore.ts)), and maps `receipt_in_use` ([SubscriptionService.ts:693-720](src/data/subscription/SubscriptionService.ts#L693-L720)). | Reused as is for migrating existing subscribers. |
| "Bought under another ID" | A purchase blocked by Play is reported as `owned_by_other_account` ([SubscriptionService.ts:672-681](src/data/subscription/SubscriptionService.ts#L672-L681)). | Already the right signal for the "Move my subscription" prompt. |
| Business data | Invoices, customers, items and business profile have **no user or account column**, so they belong to the device. Backup restore excludes `subscription_state` and `user_identity` ([SqliteBackupRepository.ts:92](src/data/backup/SqliteBackupRepository.ts#L92)). | Sign-in, sign-out and account switch never need to touch business tables. |
| Session storage | `expo-sqlite` 57 already ships `localStorage/install` and `kv-store` (`node_modules/expo-sqlite/localStorage`). | The Supabase session can be stored with **no new native module**. This is the storage Expo's own Supabase guide uses. **[Docs]** |
| Android Auto Backup | The only data-extraction rules come from `expo-secure-store` and back up shared preferences only. SQLite files are not backed up. | A Supabase session in SQLite is **not** copied to a new phone. That is correct: the user signs in again. RevenueCat's own SharedPreferences may still come back, which Phase 3A already handles. |
| Record IDs | Business rows use `generateLocalId()` (time + `Math.random`) ([src/lib/id.ts:10](src/lib/id.ts#L10)). Its own comment says to switch to real UUIDs before any sync. | Relevant to the future backend only (section 13). |
| Release status | The production AAB was built but **never submitted** to a store ([FINAL_MOBILE_RELEASE_AUDIT.md](QA_INVOICE_TEST_EVIDENCE/SUMMARY/FINAL_MOBILE_RELEASE_AUDIT.md), §"Build"). | "Existing customers on random UUIDs" are most likely **testers only**. This makes the migration low-risk. Please confirm (section 15). |

---

## 3. Your questions, answered

### Q1. Supabase vs Firebase vs native Google Sign-In

| | **Supabase Auth (recommended)** | Firebase Auth | Native Google Sign-In (earlier recommendation) |
|---|---|---|---|
| Any email address | Yes | Yes | **No**, Google accounts only |
| Email verification, password reset | Yes, links **or 6-digit codes** | Yes, links only by default | Not applicable |
| Sends the emails itself in production | **No**, needs your SMTP (about 15 min of setup) | **Yes**, works out of the box | Not applicable |
| Permanent user ID | UUID, unchanged by email change | UID, unchanged by email change | Google `sub` |
| Native module needed | **No** (pure JS, plus the `expo-sqlite` already installed) | JS SDK: no. React Native Firebase: yes, plus `google-services.json` | Yes |
| Add Google login later | Yes, `signInWithIdToken` links to the same UUID | Yes | Already there |
| Future backend fit | **Postgres** (relational, like the SQLite/Drizzle schema), Row Level Security, Edge Functions, cron, storage | Firestore (NoSQL document store; invoices with lines, payments and customers are a poor fit) | Nothing. You would still have to choose a backend later |
| Lock-in | Low. Open source, standard Postgres, users exportable | Higher | None, but no platform either |
| Free tier | 50,000 MAU, 2 projects, **pauses after about 7 days without activity** **[Docs][Verify]** | Email/password effectively free **[Verify]** | Free |

**Verdict:** Firebase has one real advantage: email delivery with no setup. Supabase wins on the things that matter long-term for Metriqo. Its Postgres database is where invoice sync will eventually live, and it lets you keep one vendor for auth, database and server functions. Native Google Sign-In no longer meets the requirements.

### Q2. Does it work without a custom backend?

Yes. Everything needed now is a call from the app to Supabase's hosted Auth API, using the **publishable (anon) key**, which is designed to be public:

| Need | How, without a server |
|---|---|
| Sign up, sign in, verify, reset, change email | `supabase-js` from the app |
| Keep the user signed in | `supabase-js` session in `expo-sqlite` localStorage, refreshed automatically |
| Delete own account | One Postgres function `delete_my_account()` (`security definer`, deletes `auth.uid()` only), called with `supabase.rpc`. Created once in the SQL editor and kept in `supabase/migrations/` in this repo |
| Delete the RevenueCat customer | **Cannot be done from the app**, because it needs RevenueCat's secret key. Do it manually from the RevenueCat dashboard, or later with a 20-line Supabase Edge Function (serverless, nothing to maintain) |

### Q3. Connecting the Supabase UUID to RevenueCat

**Rule: App User ID = `auth.users.id`, exactly as Supabase returns it.**

- It is a random v4 UUID, so it is already unguessable. Hashing it, as was proposed for Google's `sub`, adds nothing, and an unhashed ID lets the future backend join RevenueCat webhooks straight to `auth.users`.
- It never changes, whatever happens to email or password.
- **Never use the email** as the App User ID, and don't send it to RevenueCat. Support can find the UUID in Supabase by email, then look up that ID in RevenueCat.

**Where the app keeps it:** add `auth_user_id` to the existing `user_identity` row (an additive column, the same mechanism as `BUSINESS_COLUMN_UPGRADES`). This row, not the Supabase session, is the app's record of "who is signed in". So:

- At startup with no network, the app still knows the account. The RevenueCat SDK has also kept its own App User ID, so the plan shows correctly offline.
- If RevenueCat's ID differs from `auth_user_id` (for example the identify failed offline and the app was killed), startup calls `identifyUser(auth_user_id)` again. Today the retry lives only in memory (`pendingIdentity`, [SubscriptionService.ts:281](src/data/subscription/SubscriptionService.ts#L281)).
- **A purchase is blocked until the SDK's App User ID equals `auth_user_id`.** Otherwise a purchase could land on the anonymous ID.

### Q4. Restoration across reinstalls and devices

| Situation | What happens | User action |
|---|---|---|
| Paid user reinstalls | New install is anonymous and Free. User signs in, `logIn(uuid)`, and RevenueCat returns the active entitlement from its server. | Sign in only. **No Restore needed.** |
| Second device, same account | Same as above. Entitlements belong to the App User ID, **not** to the Play account on the device. | Sign in only. |
| Second device, different Google Play account | Plan unlocked by sign-in. "Manage subscription" still needs the Play account that paid. | Note this in help text. |
| Paid user changes phone | Same as reinstall. | Sign in. |
| User signs in while offline | Not possible: sign-in needs a network. After sign-in, offline use works as today, with the 3-day grace. | Nothing new. |

### Q5. Migrating subscribers currently on random or anonymous IDs

RevenueCat's rules decide this **[Docs]**:

- `logIn` from an **anonymous** ID: the anonymous customer is merged into the new one.
- `logIn` from an **identified** ID (the pre-3A random UUID): **no merge, no transfer**.
- **Restore** (and a new purchase) moves the Play receipt to the current ID when Restore behavior is **"Transfer to new App User ID"**.

| Who | Where their subscription is | Migration |
|---|---|---|
| A. Bought after Phase 3A, never signed in | `$RCAnonymousID:…` | Signs in. `logIn` merges, plan appears. **Automatic.** [Device] |
| B. Bought on a pre-3A build | Random `local_user_id` (identified) | Signs in, new account is Free. The app knows the previous ID had an active plan (its cached record is stored under that ID), so it shows **"Move my subscription to this account"**. One tap runs the existing Restore and the receipt transfers. [Device] |
| C. B, but already reinstalled | Old random ID, unreachable from the device | Signs in, Free. Taps Restore, which moves the Play receipt found on the device. |
| D. Free users | Nothing | Nothing. |

Requirements for B and C: the phone is signed in to the **Google Play account that paid**, and RevenueCat's Restore behavior is **"Transfer to new App User ID"**. Check this in RevenueCat → Project settings → General. Not changed in this analysis.

Because Pricing will **require sign-in before any purchase**, no new subscription will be created on an anonymous or random ID after release. Migration only covers people who bought before that.

### Q6. Email change, forgotten password, another account

| Event | Behaviour | RevenueCat impact |
|---|---|---|
| **Change email** | `updateUser({ email })` with Supabase "Secure email change" on: codes go to the old **and** new address. | None. The UUID is unchanged. |
| **Forgot password** | `resetPasswordForEmail` sends a 6-digit recovery code. `verifyOtp({ type: 'recovery' })` starts a session, then `updateUser({ password })`. Then sign out other sessions (`signOut({ scope: 'others' })`). | None. |
| **Lost access to the email** | No self-service fix. Support verifies ownership, for example with the Google Play order ID, and changes the email in the Supabase dashboard. | None. |
| **Sign in as another account** | Must sign out first. The app warns: *"Invoices on this phone stay on this phone and will be visible to the next account."* | `logOut` (needs a connection, as built), then `logIn(newUuid)`. The previous plan never carries over (identity-scoped cache). |
| **Session expired or refresh failed (network)** | Stay signed in. Retry later. | None. |
| **Refresh token rejected** (password reset elsewhere, account deleted) | Ask the user to sign in again. If the account no longer exists, sign out locally and call `logOut` when online. | Back to anonymous. |
| **Sign up with an email that already exists** | Supabase deliberately returns the same response, to stop account discovery. The UI must say "Check your email" in both cases. | None. |

### Q7. Security risks without a backend

| Risk | Real impact for Metriqo | Mitigation |
|---|---|---|
| RevenueCat's public-key `logIn` is not authenticated: anyone who knows an App User ID can log in as it from a modified client. | Low. UUIDs are unguessable and never shown or sent anywhere except RevenueCat. | Never display or log the UUID in release builds. Never put it in share links or PDFs. |
| A modified APK skips the check and unlocks paid limits. | **This is the real risk, and it exists today with or without accounts.** Paid limits are enforced on the device. | Turn on RevenueCat **Trusted Entitlements** (signed responses) in informational mode, keep the signed SQLite cache, and accept the rest until server-side checks arrive with the backend. |
| Credential sharing (one paid account on many phones) | Possible. Limits are also counted **per device**, not per account (the usage counter is in device SQLite). | Accept for now. A backend can count devices or invoices per account later. |
| The publishable key in the APK | By design. Safe only while every table has Row Level Security. | No tables are created now. Rule for later: **RLS on by default for every table.** |
| Brute-force and sign-up abuse | Possible. | Supabase rate limits, a minimum password length of 8, and leaked-password protection **[Verify plan tier]**. Add CAPTCHA only if abuse appears. |
| Session theft from the device | Needs a rooted phone. The session lives in app-private SQLite, excluded from Android backup. | Acceptable. The existing app lock (biometric) also protects the UI. |
| Unverified typo emails | The user pays, then can never reset the password. | **Require a verified email before purchase.** With "Confirm email" on, Supabase gives no session until the code is entered. |

### Q8. Google Play account deletion

Adding account creation **triggers the policy**. **[Docs]**

1. **In-app:** Account → Delete account. Re-enter the password, explain what is deleted, then call `rpc('delete_my_account')`, `signOut`, and RevenueCat `logOut`.
2. **Web page:** a public URL where someone can request deletion **without reinstalling the app**. It must name Metriqo or the developer. A static page with a form or support email is enough (GitHub Pages, Google Sites, or your website).
3. **Play Console → Data safety:** declare *Email address* and *User IDs* (account management, app functionality), *Purchase history* (RevenueCat), encrypted in transit, deletion available, plus the web URL.
4. **Play Console → App access:** give reviewers a **test login**. Paid flows are now behind sign-in.
5. **Privacy policy:** add Supabase (auth), your SMTP provider and RevenueCat as processors.

Wording the in-app deletion screen must include:

- Deleting the account **does not cancel the Google Play subscription**. Cancel it in Play first.
- Invoices stay on this phone. They are not stored in any account.
- The RevenueCat customer record is deleted on request within N days (a manual dashboard step until an Edge Function exists).

### Q9. SQLite data on login, logout and account switch

**Business data is never touched.** No code path in this design writes to `business`, `invoice`, `invoice_item`, `customer`, `item`, `payment`, settings or backup tables.

| Event | `user_identity` | `subscription_state` | Business tables | Google Drive backup |
|---|---|---|---|---|
| Sign up / sign in | `auth_user_id`, `email`, `account_type = registered` | Re-read for the new App User ID. Usage counter kept. | Unchanged | Unchanged (separate Google account, separate sign-in) |
| Sign out | `auth_user_id` cleared, `account_type = guest`, `local_user_id` kept | Re-read for a new anonymous ID, so Free | Unchanged | Unchanged |
| Switch account | Warn, sign out, then sign in | As above | Unchanged, **visible to the new account** | Unchanged |
| Delete account | As sign out | As sign out | Unchanged | Unchanged |
| Restore a backup | **Not touched** (excluded) | Not touched; plan re-read from RevenueCat | Replaced (existing behaviour) | Unchanged |

Recommended small addition: remember the first account that signed in on this device (`data_owner_account_id`), so the switch warning can say *"These invoices were created while signed in as a••••@example.com"*. Nothing is ever deleted or hidden.

### Q10. Costs

| Item | Now (testing, early users) | At launch | Scaling |
|---|---|---|---|
| Supabase | Free: 50k MAU, 2 projects | **Pro, $25/month**: no pausing, 100k MAU, daily backups | $0.00325 per MAU above 100k. About $350/month at 200k MAU. **[Docs][Verify]** |
| SMTP (Resend, Brevo, Amazon SES) | Free tiers cover thousands of emails a month **[Verify]** | Same | SES is about $0.10 per 1,000 emails **[Verify]** |
| Sending domain | Needed for SPF/DKIM so emails don't land in spam | About $10–15/year | Same |
| RevenueCat | Unchanged by this design | Unchanged | Unchanged |

**Free-tier risk:** a paused free project means **sign-in, sign-up and password reset stop working** until you unpause it. Signed-in users keep working offline-first, and their plan still comes from RevenueCat. Use Free during development and the closed testing track, and move to Pro before production. One Supabase project per environment is recommended (dev and prod), which fits in the 2 free projects.

### Q11. Compatibility with Expo 57, RN 0.86, TypeScript and SQLite

| Concern | Assessment |
|---|---|
| `@supabase/supabase-js` | Pure JavaScript and TypeScript-first. Expo's official guide covers it. Confirm the install against Expo 57 / RN 0.86 at install time. **[Verify]** |
| Session storage | `expo-sqlite/localStorage/install`, already installed. Uses its own storage file, separate from the Metriqo database. |
| Native build | No new native module. A new EAS build is still needed to ship. Expo Go works for development. |
| Deep links | **Not needed** with 6-digit codes. The `com.metriqo.invoice` scheme stays for Drive OAuth only. |
| Jest | Same pattern as `RevenueCatAdapter` / `FakeRevenueCatAdapter`: an `AuthAdapter` interface, a Supabase implementation, and a fake for tests. No network in tests. |
| Web build (`react-native-web`) | Works, since browsers have `localStorage`. |
| Drizzle / SQLite | One additive column migration on `user_identity`. No change to business tables. |

---

## 4. Recommended architecture

```
                         ┌──────────────────────────────┐
                         │   Supabase (hosted, no code)  │
                         │   Auth: email + password      │
                         │   SMTP: your provider         │
                         │   SQL: delete_my_account()    │
                         └──────────────▲───────────────┘
                                        │ HTTPS, publishable key
┌───────────────────────────────────────┼───────────────────────────────────┐
│ Metriqo app                           │                                   │
│                                       │                                   │
│  AuthAdapter (Supabase | Fake) ───────┘                                   │
│        │                                                                  │
│  AccountService  ── the only place that coordinates the three below ──┐   │
│        │                       │                                      │   │
│  IdentityService          SubscriptionService                  authStore │
│  user_identity row        identifyUser / clearIdentity           (UI)    │
│  (auth_user_id, email)    signed cache, offline policy                   │
│                                 │                                        │
│  Business SQLite tables         │   (never touched by any of the above)  │
└─────────────────────────────────┼────────────────────────────────────────┘
                                  │ public SDK key
                         ┌────────▼─────────┐        ┌──────────────────┐
                         │   RevenueCat      │◄──────►│   Google Play    │
                         │ App User ID = UUID│        │   Billing         │
                         └──────────────────┘        └──────────────────┘
```

Design rules:

1. **`AccountService` is the only orchestrator.** Screens call it, never Supabase or RevenueCat directly. When a backend arrives, only the adapters change.
2. **RevenueCat stays the only source of truth for the plan.** Supabase knows nothing about subscriptions for now.
3. **Free users never see auth.** Sign-in appears only at paid plan selection, paywall, Restore and the Account screen.
4. **Auth never blocks the offline app.** After the first sign-in, everything works offline as today.

---

## 5. Flows

### 5.1 Free user picks a paid plan (new user)

```
Pricing: tap "Starter monthly"
   │
   ├─ signed in and SDK ID == auth_user_id? ── yes ──► Google Play purchase (existing code)
   │
   no
   ▼
Sign in / Create account sheet
   │
   ├─ Create account: email + password ──► signUp ──► "Enter the 6-digit code"
   │                                                       │ verifyOtp(type: signup)
   │                                                       ▼
   ├─ Sign in: email + password ─────────────────► session (user.id)
   ▼
AccountService.onSignedIn(user)
   1. user_identity ← auth_user_id, email, registered
   2. SubscriptionService.identifyUser(user.id)      (RevenueCat logIn)
   3. Plan already active on this account? ── yes ──► "You're already on Business", no purchase
   4. Previous ID had an active plan? ── yes ──► offer "Move my subscription" (5.3)
   ▼
Back to Pricing with the chosen plan ──► Google Play purchase
```

### 5.2 Reinstall or new device

```
Install ──► Free, anonymous ──► Account → Sign in
   ──► identifyUser(uuid) ──► RevenueCat returns metriqo_premium ──► paid plan, no Restore
```

### 5.3 Existing subscriber from before accounts (cases B and C in Q5)

```
Signed in, plan is Free, and either
  (a) the cached record under the previous App User ID was active and paid, or
  (b) a purchase returned owned_by_other_account
   ▼
"Move your Google Play subscription to this account?"   (existing confirmRestore copy)
   ▼ tap
SubscriptionService.restore() ──► RevenueCat transfers the receipt ──► paid
   └─ receipt_in_use ──► "This subscription belongs to another Metriqo account. Sign in to that account, or contact support."
```

### 5.4 Sign out

```
Account → Sign out ──► confirm ("Invoices stay on this phone")
   ├─ offline ──► "Connect to the internet to sign out"   (clearIdentity already refuses offline)
   ▼
SubscriptionService.clearIdentity()  (RevenueCat logOut → anonymous → Free)
supabase.auth.signOut()
user_identity ← guest (local_user_id kept)
```

### 5.5 Forgot password

```
Sign in → "Forgot password?" ──► email ──► resetPasswordForEmail
   ──► "Enter the code" ──► verifyOtp(type: recovery) ──► new password ──► updateUser
   ──► signOut(scope: others) ──► continue signed in
```

### 5.6 Delete account

```
Account → Delete account ──► explain (Play subscription not cancelled; invoices stay)
   ──► re-enter password ──► rpc('delete_my_account')
   ──► clearIdentity() + signOut() ──► guest
   ──► support queue: delete the RevenueCat customer (manual until an Edge Function exists)
```

---

## 6. RevenueCat identity and subscription lifecycle

| Stage | App User ID | Plan source |
|---|---|---|
| Fresh install, Free | `$RCAnonymousID:…` | RevenueCat (Free) |
| Signs in | `logIn(uuid)`: merges the anonymous customer | RevenueCat |
| Purchases | uuid | Confirmed against CustomerInfo (existing `purchase()`) |
| Restarts, online | uuid (persisted by the SDK) | Fresh CustomerInfo, signed cache |
| Restarts, offline | uuid | Signed cache, 3-day grace (existing offline policy) |
| Signs out | new `$RCAnonymousID` | Free; the previous record is ignored because it belongs to another ID |
| Reinstalls | anonymous until sign-in, then uuid | RevenueCat server |
| Expiry, refund, cancel | uuid | Listener + refresh (existing) |
| Account deleted | anonymous | Free on this device. Play keeps billing until the user cancels. |

Invariants to keep (most already enforced since Phase 3A):

- A plan is accepted only from a CustomerInfo for the **current** App User ID.
- A stale answer never replaces a verified paid record.
- Identity switches drop listener updates.
- **New:** no purchase, paywall or Restore runs while `auth_user_id` is set but the SDK is on a different ID.
- **New:** a failed identify is persisted, through `auth_user_id`, and retried at startup, not only while the app stays open.

---

## 7. Required code changes (when approved)

### New files

| File | Purpose |
|---|---|
| `src/data/auth/AuthAdapter.ts` | Interface: `signUp`, `verifySignUp`, `signIn`, `signOut`, `requestPasswordReset`, `verifyRecovery`, `updatePassword`, `changeEmail`, `currentUser`, `deleteAccount`, `onAuthStateChange` |
| `src/data/auth/SupabaseAuthAdapter.ts` | `supabase-js` implementation; maps Supabase errors to typed kinds (`invalid_credentials`, `email_not_confirmed`, `rate_limited`, `network`, `weak_password`…) |
| `src/data/auth/FakeAuthAdapter.ts` | In-memory fake for Jest, same pattern as `FakeRevenueCatAdapter` |
| `src/data/auth/supabaseClient.ts` | `createClient` with `expo-sqlite` localStorage, `autoRefreshToken`, `persistSession`, `detectSessionInUrl: false` |
| `src/data/account/AccountService.ts` | Orchestrates auth, identity and subscription (sections 5 and 6) |
| `src/state/authStore.ts` | UI state: `signedOut`, `signingIn`, `awaitingCode`, `signedIn` |
| `src/components/auth/useRequireAccount.tsx` | One gate shared by Purchase, Paywall and Restore |
| `src/screens/auth/` | `SignInScreen`, `SignUpScreen`, `VerifyCodeScreen`, `ForgotPasswordScreen`, `NewPasswordScreen`, `ChangeEmailScreen`, `DeleteAccountScreen` |
| `supabase/migrations/0001_delete_my_account.sql` | The one SQL function. Version-controlled, run once in the dashboard |

### Modified files

| File | Change |
|---|---|
| [src/domain/identity/types.ts](src/domain/identity/types.ts) | `AuthProvider` gains `'email'`; `UserIdentity` gains `authUserId`, `dataOwnerAccountId` |
| [src/data/db/schema.ts](src/data/db/schema.ts) | Two **additive, nullable** columns on `user_identity` through the existing column-upgrade mechanism. No other table changes. |
| [src/data/identity/SqliteUserIdentityRepository.ts](src/data/identity/SqliteUserIdentityRepository.ts), `InMemoryUserIdentityRepository.ts`, [IdentityService.ts](src/data/identity/IdentityService.ts) | Read and write the new columns; `markSignedIn` / `markSignedOut` |
| [src/data/subscription/SubscriptionService.ts](src/data/subscription/SubscriptionService.ts) | Block purchase and restore when the SDK ID doesn't match the expected account; expose "previous ID had an active paid plan" for 5.3 |
| [src/state/subscriptionStore.ts](src/state/subscriptionStore.ts) | Startup: if `auth_user_id` is set and differs from the SDK ID, call `identifyUser` |
| [src/data/container.ts](src/data/container.ts) | Wire `AuthAdapter` and `AccountService` |
| [src/screens/subscription/PricingScreen.tsx](src/screens/subscription/PricingScreen.tsx) | Gate `handlePurchase` (:145), `handleRestore` (:179) and `handlePresentPaywall` (:185) |
| [src/screens/settings/AccountScreen.tsx](src/screens/settings/AccountScreen.tsx) | Replace the "no cloud account" text (:88) and the placeholder Log out (:179) with real account details, Sign out, Change email, Change password and Delete account |
| `src/navigation/types.ts`, `RootNavigator.tsx` | Auth routes |
| `.env.example`, EAS env | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| `package.json` | `@supabase/supabase-js` (the only new dependency) |

### Explicitly unchanged

Plans, prices and invoice limits (`plans.ts`); all business repositories; the Google Drive backup and its separate Google sign-in; backup payload contents; the RevenueCat entitlement and offering IDs.

---

## 8. Dashboard configuration (to do later, not done now)

### Supabase (one project per environment)

| Setting | Value |
|---|---|
| Auth → Providers → Email | Enabled. **Confirm email: on.** Secure email change: on. |
| Auth → Email templates | Confirm signup, Reset password, Change email: show `{{ .Token }}` (the 6-digit code) instead of only the link |
| Auth → SMTP | Your provider, sender `no-reply@yourdomain`, SPF and DKIM set at the domain |
| Auth → Rate limits | Review after SMTP is on (default about 30 emails/hour) **[Verify]** |
| Auth → Passwords | Minimum 8 characters; leaked-password protection if your plan includes it **[Verify]** |
| Auth → URL configuration | Site URL = your website. No app redirect URLs needed with codes. |
| SQL editor | Run `supabase/migrations/0001_delete_my_account.sql` |
| API keys | Copy the URL and the **publishable** key into EAS env. **Never** put the secret or service-role key in the app. |

### RevenueCat (check only, no change expected)

| Setting | Required value |
|---|---|
| Project settings → Restore behavior | **Transfer to new App User ID.** Other options block migration case B. |
| Entitlement / offering | Unchanged (`metriqo_premium`) |
| Trusted Entitlements | Optional SDK setting, informational mode first |

---

## 9. Testing scenarios

"Auto" = Jest against the fakes. "Device" = Play license tester on a real phone. The Test Store has no Play receipt, so transfer scenarios need Play.

| # | Scenario | Auto | Device |
|---|---|---|---|
| 1 | Free user, never sees sign-in, creates invoices | Yes | Yes |
| 2 | Paid plan tap as guest opens sign-in; cancel returns to Pricing with no purchase | Yes | Yes |
| 3 | Sign up with a non-Gmail address, code arrives, verify, purchase | Partly | **Required** |
| 4 | Wrong code, expired code, resend limit | Yes | Yes |
| 5 | Sign in with an unverified email: blocked with "Verify your email" | Yes | Yes |
| 6 | Purchase each tier while signed in; App User ID equals the Supabase UUID in the RevenueCat dashboard | Yes | One per tier |
| 7 | Uninstall, reinstall, sign in: plan back with no Restore | Yes | **Required** |
| 8 | Second phone with a different Play account, sign in: plan active | Yes | **Required** |
| 9 | Anonymous buyer (case A) signs in: merged | Yes | **Required** |
| 10 | Random-UUID buyer (case B): Move subscription, then plan active | Yes | **Required** |
| 11 | Receipt owned by another Metriqo account: `receipt_in_use` message | Yes | Yes |
| 12 | Sign out offline: refused, nothing changes | Yes | Yes |
| 13 | Sign out online: Free, invoices intact (table counts before and after) | Yes | Yes |
| 14 | Switch account: warning, invoices intact, previous plan not shown | Yes | Yes |
| 15 | Forgot password by code; other sessions signed out | Partly | Yes |
| 16 | Change email: plan and App User ID unchanged | Yes | Yes |
| 17 | Delete account: Supabase user gone, guest, invoices intact, Play subscription still billed | Partly | Yes |
| 18 | Stale or offline CustomerInfo never replaces a verified paid plan (regression) | Already covered | Yes |
| 19 | App killed while an identify is pending, relaunched online: identifies | Yes | Yes |
| 20 | Supabase unreachable at startup: signed-in user still sees the paid plan | Yes | Yes |
| 21 | Backup restore while signed in: account and plan unchanged | Yes | Yes |

---

## 10. Implementation phases

| Phase | Scope | Needs from you | Size |
|---|---|---|---|
| **0. Setup** | Supabase dev project, SMTP and domain, code-based templates, RevenueCat restore setting check | Accounts, domain | Your time, about 1 hour |
| **1. Foundation** | `AuthAdapter` + fake, Supabase client, `AccountService`, `user_identity` columns, startup reconcile, purchase guard. Tests only, no UI. | Phase 0 dev keys | Medium |
| **2. Screens** | Sign in, sign up, code, forgot password, Account screen, gate on Pricing, Paywall and Restore | – | Medium |
| **3. Migration and switching** | "Move my subscription", account-switch warning, data owner | – | Small |
| **4. Compliance** | Delete account (SQL + screen), web deletion page, Data safety, privacy policy, reviewer test account | Support email, website URL | Small, mostly content |
| **5. Verification** | Full Jest and `tsc`, invoice regression, device matrix on the internal test track | License testers | Medium |
| **6. Production** | Supabase prod project on Pro, EAS prod env, rollout | Pro plan | Small |

Phases 1 and 2 can be reviewed separately. No phase touches business data.

---

## 11. Risks and alternatives

| Risk | Likelihood | Mitigation |
|---|---|---|
| Verification emails land in spam | Medium | Own domain, SPF and DKIM; a "Didn't get it? Resend" button with cooldown |
| Free Supabase project pauses | High if left on Free in production | Pro before production |
| Users forget which email they used | Medium | Show the email on the Account screen; support can look up the Play order ID |
| Credential sharing | Low impact now | Server-side limits later |
| Requiring sign-in lowers paid conversion | Possible | Keep the flow short (email, password, code). Add Google login via Supabase later as a one-tap option on the same UUID. |
| RevenueCat merge or transfer behaves differently on a device than documented | Low | Scenarios 7 to 11 on a real device before release |

**Alternatives considered**

| Option | Why not chosen |
|---|---|
| Native Google Sign-In only (earlier recommendation) | Doesn't allow non-Google emails. No path to a future database. |
| Firebase Auth | Easier email delivery, but Firestore is a poor fit for relational invoices. A later backend would mean a second vendor or a migration. |
| Optional sign-in before purchase | Anonymous purchases are lost on reinstall unless the user knows to tap Restore. That is the original bug. |
| Magic links instead of codes | Need Android App Links verification, and fail when the email is opened on another device |
| Clerk, Auth0 | Paid sooner, and add no database for the future backend |

---

## 12. Comparison with the earlier recommendation

| | Earlier: native Google Sign-In | Now: Supabase Auth |
|---|---|---|
| Who can sign up | Google accounts only | **Any email** (Google login can be added on top) |
| Backend | None | Hosted Supabase, no server code |
| App User ID | `SHA-256("metriqo-rc-v1:" + googleSub)` | Supabase UUID, raw |
| New dependency | Google sign-in native module, Google Cloud OAuth clients and SHA-1s | `supabase-js` (pure JS), SMTP account |
| Email verification and reset | Not needed | Needed, handled by Supabase |
| Account deletion | Local, plus manual RevenueCat | SQL function, plus manual RevenueCat |
| Future backend | Must choose one later | Already in place (Postgres, RLS, Edge Functions) |
| Phase 3A sync fixes | Required | Required, **already done** |

The identity rules, migration flow, offline behaviour and data guarantees of the earlier audit all carry over unchanged. Only the identity provider changes.

---

## 13. Preparing for the future backend

Do now, at little cost:

- **Keep the plan in RevenueCat, the identity in Supabase.** Later, a RevenueCat webhook into a Supabase Edge Function fills a `subscriptions` table keyed by the same UUID, which gives server-side verification with no client change.
- **`AccountService` behind interfaces**, so cloud sync becomes a new service next to it, not a rewrite.
- **Switch new business records to real UUIDs** (`randomUuid()`, already in [src/lib/id.ts:23](src/lib/id.ts#L23)) in a later, separate change. Existing IDs stay valid. This avoids ID collisions when two devices sync.
- **Record `data_owner_account_id`.** On first sync, this tells the server which account claims the device's existing invoices.
- **RLS on every future table**, with `owner_id = auth.uid()`.

Not now: cloud tables, invoice sync, server-side limit checks, referral tracking. They all fit on top without changing the identity.

---

## 14. Not verified

| Item | How to check |
|---|---|
| Current Supabase prices, MAU quota, pausing window | supabase.com/pricing at setup time |
| RevenueCat Restore behavior setting | RevenueCat → Project settings → General |
| RevenueCat anonymous-to-identified merge on a real device | Test scenario 9 |
| `supabase-js` install against Expo 57 / RN 0.86 | Phase 1 install, `tsc`, Jest, dev build |
| Whether code-based email templates work with your SMTP provider | Phase 0 test send |
| Whether any real customer used a pre-3A build | Your knowledge of past test tracks; RevenueCat customer list |

## 15. Decisions needed

1. **Approve Supabase Auth** with codes, not links, and custom SMTP?
2. **Require a verified email before purchase?** (Recommended.)
3. **Which SMTP provider and sending domain?**
4. **Did any paying user outside your team use a build from before Phase 3A?** If not, case B in Q5 only affects testers.
5. **Support email and web URL** for the account-deletion page.
6. **RevenueCat customer deletion:** manual from the dashboard for now (recommended), or one Supabase Edge Function?
7. **Add "Continue with Google" via Supabase** in the first release, or later?

---

## Sources

- Supabase billing and quotas: https://supabase.com/docs/guides/platform/billing-on-supabase
- Supabase custom SMTP: https://supabase.com/docs/guides/auth/auth-smtp
- Supabase default email restriction: https://github.com/orgs/supabase/discussions/29370
- Supabase auth rate limits: https://supabase.com/docs/guides/auth/rate-limits
- Supabase production checklist: https://supabase.com/docs/guides/platform/going-into-prod
- Supabase native deep linking: https://supabase.com/docs/guides/auth/native-mobile-deep-linking
- Expo guide, using Supabase: https://docs.expo.dev/guides/using-supabase/
- RevenueCat identifying customers: https://www.revenuecat.com/docs/customers/identifying-customers
- RevenueCat restore behavior: https://www.revenuecat.com/docs/projects/restore-behavior
- Google Play account deletion requirements: https://support.google.com/googleplay/android-developer/answer/13327111
- Google Play announcement: https://android-developers.googleblog.com/2023/04/giving-people-more-control-over-their-data.html

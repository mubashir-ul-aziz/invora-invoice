# Metriqo Invoice: Final Pre-Production Test Flow

**App:** Metriqo Invoice v1.0.5 (`com.metriqo.invoice`)
**Run on:** a release AAB installed from the Google Play **internal testing** track (not Expo Go, not a dev build). Purchases, Google Sign-In and Drive only behave like production in a Play-signed build.

Run the phases **in order**. Each phase builds on data created in the earlier ones. Mark every step Pass / Fail and attach a screenshot for every Fail. **Any Fail in a row marked 🔴 blocks release.**

---

## 0. Before you start

### 0.1 Build and config gate 🔴

| # | Check | Expected |
|---|---|---|
| 0.1 | `npx tsc --noEmit` | 0 errors |
| 0.2 | `npx jest` | All suites pass, 0 failures |
| 0.3 | EAS `production` env has every `EXPO_PUBLIC_*` value from `.env.example` | RevenueCat `goog_` key, Google Web client ID, all 8 product IDs, support email, invoice limits all set |
| 0.4 | Free invoice limit in EAS matches what the Pricing screen and store listing promise | Same number everywhere (code default is 8) |
| 0.5 | `app.json` version / `versionCode` higher than the last Play upload | Play Console accepts the AAB |
| 0.6 | Google Cloud: the Android OAuth client has the **Play App Signing** SHA-1 (not only the upload key) | Sign-in works in the Play-installed build |
| 0.7 | RevenueCat: 8 products attached to entitlement `metriqo_premium`, in the current Offering | Pricing screen shows store prices |

### 0.2 What you need

- 2 Android phones (or 1 phone + 1 emulator with Play Store), one older/small screen if possible.
- **Google account A** (owner) and **Google account B** (second account), both added as Play **license testers**.
- A customer email address you can read, WhatsApp installed, an email app installed.
- Phone with fingerprint or face unlock enrolled.

---

## Phase 1: Fresh install and first run

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 1.1 | Install from Play internal track, open | Splash, then onboarding tour. No crash, no blank screen. | 🔴 |
| 1.2 | Go through the onboarding tour fully | Every page renders; finishes on Dashboard | |
| 1.3 | Kill and reopen the app | Tour does **not** show again | |
| 1.4 | Check Dashboard empty state | Zero totals, empty-state cards, quick actions visible | |
| 1.5 | Tap each bottom tab: Dashboard, Invoices, Customers, Settings | Each opens; tab highlight is correct; each tab keeps its own back history | |
| 1.6 | Header profile icon | Shows guest state with a Sign In option | |
| 1.7 | Use the app as a **guest** (no sign-in) for Phases 2–5 | Nothing asks you to sign in until you try to buy a plan | 🔴 |

## Phase 2: Business setup (Settings)

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 2.1 | Settings → Business profile → fill every field, pick a **logo** from gallery | Photos permission prompt shows Metriqo's text; logo saves and shows | |
| 2.2 | Try saving with required fields empty / invalid email / invalid phone | Inline validation errors, nothing saved | |
| 2.3 | Settings → Currency → change to a non-USD currency | Symbol updates on Dashboard and new invoices | |
| 2.4 | Settings → Tax → set a default tax rate | Saved. Then confirm on a new invoice whether it is applied (known issue D4 in the feature audit, decide if it blocks) | |
| 2.5 | Settings → Payment terms → e.g. Net 14 | New invoice due date = issue date + 14 | |
| 2.6 | Settings → Invoice numbering → prefix `INV-` | Next number previews as `INV-01` | 🔴 |
| 2.7 | Settings → Invoice template → open each of the 3 templates | Preview renders; selection persists after restart | |
| 2.8 | Settings → Invoice type → pick one; also open Custom invoice type and toggle fields | Saved; toggled fields appear/disappear on the invoice form | |
| 2.9 | Settings → Appearance → Light, Dark, System | Every screen readable in both themes, no white-on-white text | |
| 2.10 | Settings → Digital business card → edit, view card, QR code, Share card | Card shows business info; QR scans with another phone; share sheet opens | |

## Phase 3: Customers and items

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 3.1 | Customers → + → create customer with all fields | Appears in list | 🔴 |
| 3.2 | Create with empty name / bad email | Blocked with clear error | |
| 3.3 | Create 3 more customers; search, sort | Search filters live; sort works | |
| 3.4 | Open customer → Call, Email, Website, Maps, WhatsApp buttons | Each opens the right app with the right value | |
| 3.5 | Edit customer, change phone, save | Change shows on detail and list | |
| 3.6 | Delete a customer with **no** invoices | Deleted after confirmation | |
| 3.7 | Items → create items for at least: Quantity, Weight, Length, Area, Time, Service, Custom unit | Each saves with the right unit | |
| 3.8 | Edit and search items | Works | |

## Phase 4: Invoices (core flow) 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 4.1 | Dashboard → New invoice → pick customer → add lines → Review → Save | Saved as `INV-01`, opens Invoice Detail | 🔴 |
| 4.2 | Create 2nd invoice | `INV-02` (2-digit sequence, no random digits) | 🔴 |
| 4.3 | Line from catalog item, plus manual line | Both appear; amounts correct | 🔴 |
| 4.4 | Line with discount + tax; check by hand: qty × price − discount + tax | Line total, subtotal, tax, grand total exactly match your calculation (check rounding to 2 decimals) | 🔴 |
| 4.5 | Unit price vs total price mode on a line | Both calculate correctly | |
| 4.6 | Repeat 4.1 for each pricing method (General, Quantity, Weight, Length, Area, Volume, Time, Service, Custom) | Correct units and totals in each | |
| 4.7 | Edit an invoice line from Review, delete a line | Totals recalculate | |
| 4.8 | Very large numbers (999,999.99 × 1000), 0 qty, negative, letters | Large values format correctly; invalid ones blocked | |
| 4.9 | Long description (300+ chars), emoji, Arabic/Urdu text | Saves; displays; PDF does not break layout | |
| 4.10 | Issue date default | **Today's local date**, also when tested late evening (known D2 UTC issue, test at 11 pm local) | 🔴 |
| 4.11 | Edit a saved invoice (notes, date, line) | Changes saved; number unchanged | |
| 4.12 | Duplicate an invoice | New invoice with next number | |
| 4.13 | Delete an invoice | Confirmation, then gone from list and Dashboard totals | |
| 4.14 | Invoices tab: search by number and customer; status filters; sort | All correct | |
| 4.15 | Invoice with past due date | Shows **Overdue**; Dashboard overdue count updates | |
| 4.16 | Leave the Create flow halfway with Back | No half-saved invoice appears, no crash | |

## Phase 5: Payments

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 5.1 | Invoice Detail → Record payment, partial amount | Status **Partially paid**, balance correct | 🔴 |
| 5.2 | Record the rest | Status **Paid**, balance 0 | 🔴 |
| 5.3 | Try paying more than the balance | Blocked | |
| 5.4 | Edit a payment, delete a payment | Status and balance roll back correctly | |
| 5.5 | Payment history: filter by method | Correct list and total | |
| 5.6 | Customer detail and Dashboard totals | Match the payments recorded | 🔴 |

## Phase 6: PDF and sharing 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 6.1 | Open PDF preview for each of the 3 templates | Logo, business info, customer, lines, totals, page numbers all correct | 🔴 |
| 6.2 | Invoice with 40+ lines | Multi-page PDF, no cut rows, page numbers correct | |
| 6.3 | Share PDF | File name is the invoice number (e.g. `INV-01.pdf`), opens in other apps | 🔴 |
| 6.4 | Email with attachment | Email app opens with PDF attached | |
| 6.5 | Print | System print dialog opens | |
| 6.6 | WhatsApp share / Share link | Note what the customer receives. Known D3: link only works in Metriqo. Decide if it blocks. | |
| 6.7 | Open the PDF on a laptop | Text readable when printed on A4 and Letter | |

## Phase 7: Security

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 7.1 | Settings → Security → turn on App Lock + Biometric unlock | Biometric prompt to confirm | |
| 7.2 | Send app to background, reopen; kill and reopen | Lock screen each time; unlocks with fingerprint/face | 🔴 |
| 7.3 | Cancel biometric | Stays locked; device PIN fallback works | 🔴 |
| 7.4 | Turn App Lock off | No lock on reopen | |

## Phase 8: Backup and restore 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 8.1 | Settings → Backup & restore → create local backup / export | File created and shareable | 🔴 |
| 8.2 | Settings → Cloud backup → connect Google Drive (account A) | Account chooser, consent, connected | 🔴 |
| 8.3 | Back up now | Success; appears in Cloud backup history | 🔴 |
| 8.4 | Turn on automatic backup; edit data; reopen app later | Auto backup runs; history shows a new entry | |
| 8.5 | Backup with airplane mode on | Clear offline message, no crash, session kept | |
| 8.6 | Add a test invoice, then **restore** the earlier backup | Data returns exactly to the backup state (invoices, customers, payments, settings, logo) | 🔴 |
| 8.7 | Delete one backup from history | Removed | |
| 8.8 | **Second phone**: install fresh, restore from Drive | Full data appears; next invoice number continues correctly (no duplicate `INV-xx`) | 🔴 |

## Phase 9: Google Sign-In and account rules 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 9.1 | Header profile icon → Sign In with **account A** | Signs in; profile shows A's name/photo; guest data now belongs to A, nothing lost | 🔴 |
| 9.2 | Cancel the Google sheet | Nothing changes, no error loop | |
| 9.3 | Sign in with airplane mode on | Clear error, still usable as before | |
| 9.4 | Sign Out (confirm dialog) | All data still visible | 🔴 |
| 9.5 | While signed out: try create/edit invoice, customer, item, payment, settings, restore, delete backup | Every one blocked with the read-only notice/toast; nothing changes | 🔴 |
| 9.6 | While signed out: view, PDF share, export backup | Allowed | |
| 9.7 | Sign in with **account B** | Refused with the "data belongs to a••••@gmail.com" message. Nothing changed, still read-only | 🔴 |
| 9.8 | Kill app, reopen | Still read-only, still refuses B | 🔴 |
| 9.9 | Sign back in with A | Data unchanged and editable again | 🔴 |

## Phase 10: Subscriptions and limits (license tester, real Play billing) 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 10.1 | Settings → Plans & subscription | 5 plans (Free, Starter, Business, Pro, Unlimited), monthly/yearly toggle, **store prices in local currency** | 🔴 |
| 10.2 | Usage meter on Free | Shows `used / limit` for this month | |
| 10.3 | As Free, create invoices up to the limit, then one more | Limit modal appears; no invoice created beyond limit | 🔴 |
| 10.4 | As a **guest**, tap a paid plan | Asked to sign in first; cancelling sign-in starts **no** purchase | 🔴 |
| 10.5 | Signed in as A: buy Starter monthly (test card "always approves") | Play sheet → success; plan shows Starter; limit raised immediately | 🔴 |
| 10.6 | Cancel the Play purchase sheet | Clear "cancelled" message, plan unchanged | |
| 10.7 | Test card "declines" | Clear failure message, plan unchanged | |
| 10.8 | Upgrade Starter → Pro, then downgrade Pro → Business | Play shows proration/replacement; app shows correct plan after it takes effect (D6 in audit: must be device-tested) | 🔴 |
| 10.9 | Monthly → yearly | Works | |
| 10.10 | Reinstall app, sign in with A, tap **Restore purchases** | Paid plan comes back | 🔴 |
| 10.11 | Second phone, sign in with A | Same plan active | |
| 10.12 | Cancel subscription in Play Store, wait for test expiry (~5 min for monthly test) | App drops to Free; data stays; limit back to Free | 🔴 |
| 10.13 | Purchase with airplane mode / RevenueCat unreachable | Fallback prices shown; no crash; app still usable | |
| 10.14 | Check RevenueCat dashboard | Customer ID is a 64-char hash (not email, not random); transactions recorded | |

## Phase 11: Account, help and other screens

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 11.1 | Settings → Account | Shows email, plan, sign-in state correctly | |
| 11.2 | Delete Account → Cancel | Nothing happens | |
| 11.3 | Delete Account → Request | Email app opens to the support address, subject `Metriqo Account Deletion Request`, body has email, plan, reference, version; info message shown; user still signed in, data untouched | 🔴 |
| 11.4 | Delete Account as a guest | Body says "Not signed in on this device" | |
| 11.5 | Help & Feedback → contact support | Email app opens to the correct support address | |
| 11.6 | How to Use Metriqo | Content loads | |
| 11.7 | Refer & Earn | Screen works; no fake/broken promise | |
| 11.8 | Rate Metriqo | Opens Play listing / in-app review | |
| 11.9 | Look for fake UI: Log out with nothing behind it, "coming soon" promos, Upgrade Storage screen | Nothing misleading visible (audit D9) | |

## Phase 12: Data safety and app updates 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 12.1 | **Upgrade test:** install the version currently live on Play, create data, then update to the new build from internal track | All data kept; migrations run; invoice numbering continues; no crash | 🔴 |
| 12.2 | Force-stop during invoice save (swipe app away right after tapping Save) | Either fully saved or not saved; never half an invoice | |
| 12.3 | Low storage / airplane mode for a full session | Everything except sign-in, purchase and Drive works offline | 🔴 |
| 12.4 | Change phone date to next month | Free usage counter resets to 0 | |
| 12.5 | Change phone language and region (e.g. Arabic RTL, comma decimal) | Layout usable; amounts parse and format correctly | |
| 12.6 | Large dataset: 200 invoices, 100 customers | Lists scroll smoothly; Dashboard opens < 2 s | |

## Phase 13: UI and device checks

| # | Step | Expected |
|---|---|---|
| 13.1 | Small screen (≈5") and tablet | No clipped buttons or text |
| 13.2 | Largest system font size | Text wraps, buttons still tappable |
| 13.3 | Keyboard on every form | Fields not hidden behind keyboard; Save reachable |
| 13.4 | Android back gesture on every screen | Goes back one step; never exits app unexpectedly mid-form |
| 13.5 | Rotate device | Stays portrait |
| 13.6 | Dark mode on every screen and PDF preview | Readable |
| 13.7 | Toasts and errors | Plain-language, no raw error codes or stack traces |

## Phase 14: Store release checklist 🔴

| # | Check |
|---|---|
| 14.1 | Play Console: app content, Data safety form (Google account email, purchase history, on-device data, Drive) matches what the app does |
| 14.2 | Privacy policy URL live and mentions Google Sign-In, Drive backup, RevenueCat |
| 14.3 | Account deletion URL / instructions filled in Play Console (required for apps with sign-in) |
| 14.4 | Subscription products **Active** in Play Console with correct prices and base plans |
| 14.5 | Store screenshots and description match the current app and plan limits |
| 14.6 | Pre-launch report in Play Console: no crashes, no accessibility blockers |
| 14.7 | Staged rollout planned (start at 10–20%) with crash monitoring |

---

## Sign-off

| Phase | Result | Tester | Date |
|---|---|---|---|
| 0 Build/config | | | |
| 1 First run | | | |
| 2 Business setup | | | |
| 3 Customers/items | | | |
| 4 Invoices | | | |
| 5 Payments | | | |
| 6 PDF/sharing | | | |
| 7 Security | | | |
| 8 Backup/restore | | | |
| 9 Sign-in/accounts | | | |
| 10 Subscriptions | | | |
| 11 Account/help | | | |
| 12 Data safety/updates | | | |
| 13 UI/devices | | | |
| 14 Store checklist | | | |

**Release only when every 🔴 row passes**, and every open audit issue (D2 dates, D3 share link, D4 default tax, D7 paper size) has been fixed or consciously accepted in writing.

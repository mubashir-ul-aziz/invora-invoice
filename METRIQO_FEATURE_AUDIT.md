# Metriqo Feature Audit

Audit date: 2026-11-08. Commit: `3ce3651` (branch `dev`, app version 1.0.4).

**Bottom line:** the invoicing core is well built, but Metriqo is not ready for a paid public launch. The fastest route to 100 paying customers is to fix about a week of launch blockers, make invoices usable in the UK and EU, then ship payment reminders as the main reason to pay.

## How this was verified

| Check | Result |
|---|---|
| Source read | Navigation, screens, stores, services, schema, PDF, backup and subscription code |
| `tsc --noEmit` | Fails with 8 errors, all from one syntax error at `src/screens/subscription/__tests__/outcomeMessages.test.ts:54`. Production code compiles. |
| `jest` | 205 of 208 suites and 1,373 of 1,379 tests pass. 3 suites fail. 5 failing tests reproduced on a focused rerun. The 6th appeared only in the full run, so it looks load-related. |
| Import graph from `App.tsx` | 271 modules reachable, 35 `src` files never imported by the app |

**Not verified:**
- The app was not run on a device or emulator. SQLite behaviour, PDF output, Google Drive OAuth and real Google Play purchases were checked by reading code only.
- EAS environment variables are not visible from the repo.
- No competitor, store-policy or tax-law research was done. Anything marked **[Verify]** is an assumption.

Everything not marked [Verify] comes from the code.

---

## Task 1: Feature audit

### 1.1 Launch-critical defects

| # | Severity | Finding | Evidence |
|---|---|---|---|
| D1 | Critical | **The app locks every user after 24 hours without verification, including Free users.** Only verify, restore and export remain available. This contradicts the offline-first goal and the "Works offline" plan bullet. A RevenueCat outage would lock out every installed user. The 3-day offline grace can never be reached, because the gate fires first. This gate was added deliberately on 2026-10-29, so it is your call, but I recommend changing it. | `domain/subscription/verificationPolicy.ts:53`, `SubscriptionService.ts:326` (`enforced: adapter.isAvailable()`), `App.tsx:59`, `plans.ts:277`, `AccountScreen.tsx:84` |
| D2 | Critical | **"Today" uses UTC while being treated as a local date.** On a US evening a new invoice defaults to tomorrow's date, and an invoice due today shows Overdue hours early. | `domain/invoice/formMapping.ts:75`, `domain/invoice/status.ts:22`, `InvoiceDetailScreen.tsx:527`, `domain/dashboard/calculations.ts:68` |
| D3 | Critical | **Customers receive a dead link.** Share Link and the WhatsApp message send `metriqo://invoice/<id>`. It only targets an installed Metriqo app, and `NavigationContainer` has no `linking` config, so even then it opens no invoice. The screen labels it "Client portal URL", but no portal exists. WhatsApp sends no PDF. | `LocalInvoiceShareLinkService.ts:23`, `pdfStore.ts:208,218`, `InvoicePdfPreviewScreen.tsx:316`, `App.tsx:55` |
| D4 | High | **The default tax rate does nothing.** It is saved and described as "applied to new invoices", but nothing in the invoice flow reads it. Manual lines start with no tax. | `InvoiceSettingsScreen.tsx:212`, `SettingsScreen.tsx:136`, `domain/invoice/snapshot.ts:73` |
| D5 | High | **Free users cannot record a payment after 24 hours.** Most invoices are paid later than that, so they stay Unpaid or Overdue on the dashboard indefinitely. The lock also blocks PDF re-sends. Free users see a broken ledger instead of a clear reason to upgrade. | `RootNavigator.tsx:55-59`, `invoiceAccess.ts:147`, `plans.ts:68` |
| D6 | High | **Subscription tests are out of step with the code.** Plan-change tests expect tier-based rules, but the code ranks changes by store price. The code does pass replacement info on Google Play, so this is not proof of a billing bug. The upgrade and downgrade paths still need a real Play test before launch. | `SubscriptionService.ts:515-529`, `planChange.ts`, `SubscriptionService.test.ts:323-377`, `PricingScreen.test.tsx:241` |
| D7 | High | **PDFs are US Letter only, which is wrong for the UK and EU.** No paper size is set, so `expo-print` uses 612×792. | `ExpoPdfService.ts:19` |
| D8 | High | **Old invoices change after the fact.** PDFs re-read the current business profile, customer record and custom field selection. Changing an address or tax ID rewrites past invoices. | `pdfStore.ts:84-101`, `buildInvoicePdfData.ts:43-58` |
| D9 | Medium | **Untrue or fake UI is still visible:** a Log out button with nothing to log out of, a Cloud Backup upgrade promo, "Automated invoices, receipts & reminders will be sent here", and a "Download PDF" menu item that opens a preview. | `AccountScreen.tsx:111,175`, `CreateCustomerScreen.tsx:208`, `InvoiceDetailScreen.tsx:217` |
| D10 | Medium | **Totals mix currencies.** Dashboard, invoice list and payment totals add all invoices together and show the current business symbol. Changing currency produces wrong totals. | `domain/dashboard/calculations.ts:87`, `DashboardSummaryCard.tsx:24`, `InvoiceListScreen.tsx:111`, `PaymentHistoryScreen.tsx:49` |
| D11 | Medium | **Build configuration can drift.** The Free limit is 5 in code and 8 in local `.env`, and EAS cloud builds do not read `.env`. Confirm the `goog_` key and limits exist in EAS. | `plans.ts:60`, `.env`, `eas.json` |

### 1.2 Feature status

| Area | Feature | Status | Notes and evidence |
|---|---|---|---|
| **Invoicing** | 3-step create flow | Complete | `CustomerListScreen` picker, `CreateInvoiceItemsScreen`, `InvoiceReviewScreen` |
| | Atomic save, frozen line items | Complete | Transactions in `SqliteInvoiceRepository.ts:146,200` |
| | Edit, duplicate | Complete | Customer and pricing method are fixed after creation |
| | Delete | Partial | Hard delete only. No void or credit note, and it leaves numbering gaps. |
| | Automatic numbering | Partial | Forced format like `INV-483920-1`. The start number is read-only, so users cannot continue an existing sequence. `business/types.ts:146`, `InvoiceSettingsScreen.tsx:133` |
| | Derived status | Broken near day boundaries | See D2 |
| | Search, status filter, sort | Complete | `InvoiceListScreen` |
| | Line discount and tax | Complete | Invoice-level discount, shipping and deposit are Missing |
| | Default payment terms | Complete | Prefills terms and due date |
| | Default tax rate | Broken | See D4 |
| | Drafts | Missing | The "DRAFT" badge is memory only. Closing the app loses the invoice. |
| | Multi-currency per invoice | Partial | Stores a currency snapshot, but it always comes from the business setting |
| **Pricing methods** | General, Quantity, Weight, Length, Area, Volume, Time, Service, Custom | Complete | `invoiceTypeRegistry.ts`. General, Quantity and Service are functionally identical, which adds choice without adding value. |
| | Unit or total price per line, custom units | Complete | `calculations.ts:104`, `customUnits.ts` |
| | Custom fields preserved per invoice | Partial | Old custom invoices follow the current field selection |
| **Payments** | Record, edit, delete, partial | Complete | Capped at remaining balance |
| | Payment history and method filter | Complete | Hard to find, see 1.4 |
| | Payment details on invoice | Missing | No bank, IBAN, sort code or pay-link fields anywhere |
| | Receipts | Missing | |
| | Online payments | Missing | Correct for now, see Task 5 |
| **Customers** | Create, edit, search, sort, balances | Complete | Single free-text address |
| | Contact actions | Complete | Call, email, website, maps, WhatsApp |
| | History | Partial | Locked on Free, but Customer Detail still shows the invoice and payment ledger, so the lock adds little |
| | Delete | Partial | Blocked by a foreign key when invoices exist, with a misleading "try again" error. `CustomerListScreen.tsx:146` |
| | Customer tax or VAT ID | Missing | `customer` table has no such column |
| | Import from contacts or CSV | Missing | |
| **Items** | Catalog create, edit, search, picker | Complete | Items are tied to one pricing method. The screen is hard to reach, see 1.4. |
| | Inventory, barcode | Missing | Correctly not built |
| **PDF** | 3 templates, logo, page numbers, tables | Complete | `renderInvoiceHtml.ts`, generated on device |
| | Print and share sheet, email attachment | Complete | `ExpoPdfService.ts` |
| | Paper size | Broken for UK/EU | See D7 |
| | Readability | Partial | Text is 8px, tables 7.5px, descriptions 6.5px. `renderInvoiceHtml.ts:49,78,85` |
| | File name | Partial | Shares the generated file with no rename to the invoice number. `ExpoPdfService.ts:47` |
| | WhatsApp and link sharing | Broken | See D3. The Share PDF sheet is the working path. |
| | Historical accuracy | Partial | See D8 |
| **Reports** | Dashboard totals, status counts, recent invoices | Partial | Lifetime figures only, no date range. Currency issue in D10. |
| | Reports, tax summary, CSV | Missing | No report screen or CSV code exists |
| **Subscriptions** | RevenueCat, 5 plans, paywall, restore, manage | Partial | Code is complete. Real Play flows are unverified, see D6. |
| | Invoice limit and usage counter | Complete | Enforced in `invoiceStore.create`, resists deleting invoices to reclaim slots |
| | Signed cache and clock-rollback protection | Complete | `cacheCodec.ts`, `offlinePolicy.ts` |
| | 24-hour verification | Harmful as designed | See D1 |
| | Tier differentiation | Partial | The four paid tiers differ only in invoice count |
| | iOS purchases | Missing | No `appl_` path in `revenueCatConfig.ts:78`. The app can be built for iOS but cannot sell there. |
| **Backups** | Export, import, validation, safety copy, history | Complete | Well designed. Files are not encrypted. |
| | Google Drive and auto backup | Partial | Code exists, UI says "Coming soon" and local `.env` has no client ID. `BackupScreen.tsx:247` |
| | Paid cloud backup | Static | No backend, no URL, upgrade always returns unavailable. `PlaceholderCloudUpgradeService.ts:18` |
| **Offline** | Create, edit, PDF, payments, dashboard on device | Complete until blocked | Stopped by D1 after 24 hours |
| **Other** | App Lock and biometrics | Complete | `AppLockGate` |
| | Digital card and vCard QR | Complete | Its share link has the same dead-link problem as D3 |
| | Guest identity for RevenueCat | Complete | Google account linking fields are unused |
| | Onboarding | Missing | A new user can issue a PDF headed "Your Business". `buildInvoicePdfData.ts:44` |
| | Notifications | Missing | `expo-notifications` is not installed |
| | Privacy, terms, support links in app | Missing | |
| | Crash reporting | Missing | Android vitals in Play Console is enough for launch **[Verify]** |
| | Localization | Missing | English only, fixed `€3,000.00` number format |

### 1.3 Unused or static code

Safe to review and remove:
- `src/components/customer/CustomerFormFields.tsx`
- `src/components/customer/CustomerSummaryCard.tsx`
- `src/domain/businessCard/formMapping.ts`
- `src/data/customerActivity/NullCustomerActivityRepository.ts`
- `src/data/paymentTotals/ZeroPaymentTotalsRepository.ts`
- `drizzle/migrations.js` and the `drizzle/` files, if you confirm they are only reference material. Startup uses `CREATE_TABLES_SQL` instead.
- `expo-application` has no import in app code. Check that no native dependency needs it first.

Keep:
- The `InMemory*` and `Fake*` files, `testHarness.ts` and `testFixtures.ts`, which are test doubles.
- `src/domain/customer/filtering.ts` and `src/domain/item/filtering.ts`, which support those tests.
- `src/lib/secureStoreWebShim.ts`, which is used by `metro.config.js`.

Static or placeholder functionality: Log out, Cloud Backup and its history, Upgrade Storage, and the invoice and card share links.

Cleanup candidates:
- `allowedPricingMethods` is `'all'` on every plan, so it has no effect.
- `startCreateInvoice` is copied across 3 screens.

### 1.4 UX problems

1. **Items and Payments are buried.** The route is Settings, then Digital Business Card, then Business, then a tile. `DigitalCardScreen.tsx:122`, `BusinessScreen.tsx:223,226`.
2. **Naming is inconsistent.** Settings says "Invoice type" while the rest of the app says "Pricing Method". Nine methods is a lot to meet on first use.
3. **"DRAFT" and "Save & Issue" appear together,** but drafts do not exist.
4. **Due dates cannot be set in the past,** which blocks entering older invoices during migration. `InvoiceDetailsFormFields.tsx:56`.
5. **Pricing opens with the lock message by default,** even from Settings, because `reason` falls back to `invoice_limit`. `PricingScreen.tsx:104`.
6. **Copy is formal and accounting-heavy:** "accounts receivable ledger", "Settlement Progress", "Aging Timeline".
7. **Lists will slow down with volume.** Each customer balance reloads all invoices and lines. `customerBalancesStore.ts:37`, `SqliteInvoiceRepository.ts:90`.

---

## Task 2: Missing features

Codebase column: confirmed absent or incomplete. Competitor column: **[Verify]** from general product knowledge. Check current listings before relying on it.

| Missing feature | Customer pain | Codebase | Competitors [Verify] |
|---|---|---|---|
| Payment reminders | Chasing late payers | Absent | Common |
| Payment instructions | Client does not know how to pay | Absent | Standard |
| Tax and VAT handling, A4 | Invoice may be unusable in UK/EU | Partial | Common |
| First-run setup | User stalls before first invoice | Absent | Common |
| Reports and CSV | Tax time and accountant requests | Absent | Common |
| Recurring invoices | Monthly retainers retyped | Absent | Common |
| Estimates or quotes | Quote retyped as invoice | Absent | Common |
| Drafts, void, credit notes | Mistakes and unfinished work | Absent | Common |
| Automatic backup | Lost phone means lost records | Partial | Usually cloud sync |
| Receipts | Client asks for proof of payment | Absent | Common |
| Branding | Invoices look generic | 3 fixed templates | Common |
| Per-invoice currency | Cross-border freelancers | Partial | Common |
| Invoice-level discount, shipping, deposit | Common job structures | Absent | Common |
| Online card payments | Faster payment | Absent | Common, usually needs a backend |
| Read receipts | "Did they see it?" | Absent | Common, needs a backend |
| Photos and attachments | Proof of work | Absent | Some |

Metriqo's possible edge is offline-first use, no account, and pricing by length, area, volume and weight. That suits trades, fabrication and materials businesses. **[Verify]** whether those users want it enough to pay.

---

## Task 3: Top 10 next features

Build these after the Week 1 blockers. Estimates are for one developer.

Two rules apply to any schema change:
- Update both `CREATE_TABLES_SQL` and the matching `*_COLUMN_UPGRADES` list in `schema.ts`.
- Add new data to the backup payload and `domain/backup/validation.ts`, because backup tables are listed explicitly.

### 1. Payment reminders
- **Purpose:** Prompt the owner when invoices are due, then send a follow-up in one tap.
- **Problem solved:** Late payment and awkward manual chasing.
- **Target users:** All, especially freelancers and service businesses.
- **Priority / difficulty / time:** P0, Medium, 5-6 days.
- **Retention and paid impact:** Very high. It is the only feature here that brings users back unprompted.
- **Screens:** Send Reminder on Invoice Detail, Reminder Settings, "Needs follow-up" on Dashboard.
- **Database:** `reminder_log`, plus reminder settings on `app_settings`.
- **Services:** `domain/reminders`, a notification service using `expo-notifications` (needs a new native build), and the existing PDF share and email paths. Reschedule on invoice, payment and restore changes.
- **Offline:** Scheduling and alerts work offline. Sending through WhatsApp or email needs a connection.
- **Plan:** One-tap reminder Free. Scheduled alerts, templates and follow-up history Paid.

### 2. Payment details on invoices
- **Purpose:** Print bank details and an optional user-pasted payment link.
- **Problem solved:** Clients cannot pay without asking how.
- **Target users:** All.
- **Priority / difficulty / time:** P0, Easy, 1-2 days.
- **Retention and paid impact:** High for activation, indirect for revenue.
- **Screens:** Invoice Settings, and a "How to pay" PDF section.
- **Database:** `business.payment_instructions`, `business.payment_link`.
- **Services:** None new. Update `renderInvoiceHtml` and `buildInvoicePdfData`.
- **Offline:** Yes.
- **Plan:** Free.

### 3. Regional invoice pack
- **Purpose:** Make invoices credible in the US, UK and EU.
- **Includes:** A4 or Letter, Tax/VAT/GST label, tax totals by rate, customer tax ID, working default tax, editable start number, optional business code, and frozen seller and buyer details.
- **Problem solved:** Fixes D4, D7 and D8, and removes a reason for UK/EU users to reject the app. **[Verify]** the required invoice fields with a local accountant or official guidance.
- **Target users:** UK and EU businesses first, all users benefit.
- **Priority / difficulty / time:** P0, Medium, 5 days.
- **Retention and paid impact:** High. It decides whether invoices are usable at all.
- **Screens:** Invoice Settings, Customer forms, PDF.
- **Database:** `customer.tax_id`, `business.paper_size`, `business.tax_label`, a numbering option, and seller and buyer snapshot columns on `invoice`.
- **Services:** PDF rendering and draft creation.
- **Offline:** Yes.
- **Plan:** Free.

### 4. Guided first-run setup
- **Purpose:** Business details, region defaults, then a first invoice.
- **Problem solved:** Empty start and "Your Business" PDFs.
- **Target users:** All new installs.
- **Priority / difficulty / time:** P0, Easy, 2-3 days.
- **Retention and paid impact:** High for activation.
- **Screens:** One 3-step onboarding flow.
- **Database:** `app_settings.onboarded_at`.
- **Services:** Existing profile and settings stores.
- **Offline:** Yes.
- **Plan:** Free.

### 5. Finish automatic Google Drive backup
- **Purpose:** Enable the existing Drive flow and show backup health.
- **Problem solved:** The phone is the only copy of the user's records.
- **Target users:** All, especially paying users.
- **Priority / difficulty / time:** P0, Easy, 2 days plus Google Cloud setup and device testing.
- **Retention and paid impact:** High trust and a clear paid benefit.
- **Screens:** Backup, plus a "last backed up" Dashboard nudge.
- **Database:** None, `last_backup_at` exists.
- **Services:** `ExpoGoogleDriveBackupService`, `AutoBackupRunner`. Test the OAuth redirect on a release build.
- **Offline:** No for upload. Manual export works offline.
- **Plan:** Manual export Free. Automatic Drive backup Paid.

### 6. Reports and CSV export
- **Purpose:** Income, tax collected, unpaid by customer, by date range.
- **Problem solved:** Tax time and accountant requests.
- **Target users:** All, especially established businesses.
- **Priority / difficulty / time:** P1, Medium, 4-5 days.
- **Retention and paid impact:** High, a strong annual-plan reason.
- **Screens:** Reports hub with date filter.
- **Database:** None. Group results by currency.
- **Services:** `domain/reports`, CSV writing through existing file system and sharing packages.
- **Offline:** Yes.
- **Plan:** Current-month summary Free. History and CSV Paid.

### 7. Recurring invoices
- **Purpose:** Create repeat invoices on a schedule.
- **Problem solved:** Retyping monthly work.
- **Target users:** Consultants, retainers, cleaners, landlords.
- **Priority / difficulty / time:** P1, Medium, 4-5 days.
- **Retention and paid impact:** Very high for retention.
- **Screens:** Repeat option on Invoice Detail, Recurring list.
- **Database:** `recurring_invoice` with a saved template, interval and next date.
- **Services:** A runner on app open modelled on `AutoBackupRunner`. Create through `invoiceStore.create` so limits still apply. Prepare invoices for review, never send automatically.
- **Offline:** Yes, but invoices are created when the app is opened.
- **Plan:** Paid.

### 8. Estimates that convert to invoices
- **Purpose:** Quote first, then convert in one tap.
- **Problem solved:** Duplicate entry and lost quotes.
- **Target users:** Trades, contractors, project work.
- **Priority / difficulty / time:** P1, Medium, 6-7 days.
- **Retention and paid impact:** High.
- **Screens:** Reuse create, list, detail and PDF screens with a document type.
- **Database:** `invoice.document_type`, estimate status, converted invoice link, separate numbering.
- **Services:** Exclude estimates from dashboard, payment and usage queries. Remove the hard-coded "Invoice" title at `renderInvoiceHtml.ts:204`.
- **Offline:** Yes.
- **Plan:** Paid.

### 9. Invoice lifecycle
- **Purpose:** Saved drafts, Sent status, Void and later credit notes.
- **Problem solved:** Lost work and unsafe deletion of issued invoices. **[Verify]** credit-note rules by country.
- **Target users:** All, especially VAT-registered businesses.
- **Priority / difficulty / time:** P1, Medium, 4-5 days.
- **Retention and paid impact:** Medium, mostly trust.
- **Screens:** Invoice list filters, Detail actions, Review.
- **Database:** `invoice.state`, `sent_at`, `voided_at`, `void_reason`. Reserve the number on issue.
- **Services:** Invoice store and usage tracking.
- **Offline:** Yes.
- **Plan:** Free.

### 10. Branded documents and receipts
- **Purpose:** Accent color, signature, no Metriqo footer, and PDF receipts.
- **Problem solved:** Generic-looking documents and proof-of-payment requests.
- **Target users:** Freelancers and client-facing businesses.
- **Priority / difficulty / time:** P1, Easy, 3 days.
- **Retention and paid impact:** Medium-high, and an easy paid benefit to understand.
- **Screens:** Invoice Templates, Payment detail action.
- **Database:** `business.accent_color`, `business.signature_uri`. Include the signature in backup assets.
- **Services:** PDF renderer and a receipt template.
- **Offline:** Yes.
- **Plan:** Paid.

---

## Task 4: MVP and monetization

### Essential before public launch

1. Remove the lockout for Free and offline use (D1).
2. Fix local dates (D2).
3. Remove dead links and share the PDF instead (D3).
4. Make default tax work (D4).
5. Let Free users record payments on all invoices (D5).
6. Fix the test suite and run real Play purchase, upgrade, downgrade, cancel and restore tests (D6).
7. Add A4 and raise PDF text size (D7).
8. Remove fake or unavailable UI (D9).
9. Add payment details and first-run setup.
10. Add privacy policy, terms and support links.
11. Confirm EAS values and choose the final Free limit (D11).
12. Launch on Android only, and remove iOS from launch claims.

### Wait until after launch

Recurring invoices, estimates, credit notes, per-invoice currency, invoice-level adjustments, customer import, and any iOS release.

### Plan recommendations

Pricing below is a hypothesis to test. **[Verify]** against current competitor pricing.

| Plan | Price | Recommended contents |
|---|---|---|
| **Free** | $0 | 5 invoices a month, 30-day invoice access, payment recording always available, one-tap reminders, manual backup, small "Made with Metriqo" PDF footer |
| **Starter** | Existing $5 / $48 products | Higher limit such as 30 a month, full history, scheduled reminders, automatic backup, branding, receipts |
| **Business** | Existing $10 / $96 products | Unlimited invoices, reports and CSV, recurring invoices, estimates |

Why this structure:
- **Replace four count-only tiers with two feature-based tiers.** Keep `pro` and `unlimited` products in the store but stop showing them. No new store products are needed.
- **Replace the 24-hour Free lock with 30 days.** The current lock frustrates users before they see value. The window is one constant, and removing `GuardedRecordPayment` keeps payments open.
- **The Metriqo footer doubles as marketing** on every Free invoice sent.
- **Add feature flags to `PlanConfig`** next to `monthlyInvoiceLimit`, and read them through `EntitlementService`. Do not check plan names in screens.
- **Show Yearly first.** `PricingScreen.tsx:108` defaults to monthly.
- **Show upgrades at value moments:** first overdue invoice, CSV export, adding a reminder. Stop opening Pricing with a lock message.
- **Test a 7-day trial** through Google Play offers. **[Verify]** setup with RevenueCat.

---

## Task 5: Final roadmap

### Readiness score: 55 / 100

| Criterion | Weight | Score | Reason |
|---|---:|---:|---|
| Core invoicing workflow | 25 | 20 | Strong flow and data integrity. Missing drafts, void and numbering control. |
| PDF and delivery | 15 | 9 | PDFs work. Letter only, small text, dead links. |
| Getting paid | 15 | 5 | Manual tracking only. No payment details or reminders. |
| Offline and data safety | 15 | 8 | Solid storage and export. 24-hour lock, Drive unfinished. |
| Monetization readiness | 15 | 8 | Integration built. Real flows untested, tiers undifferentiated, Free too harsh. |
| US, UK and EU fit | 10 | 3 | Default tax broken, no VAT structure or A4, date bug. |
| Launch hygiene and UX | 5 | 2 | No onboarding or legal links, some fake UI. |
| **Total** | **100** | **55** | |

### Top 5 missing features

1. Payment reminders
2. Payment details on invoices
3. Regional tax, VAT and A4 support
4. First-run setup
5. Reports and CSV export

### Single best feature to build next: payment reminders

Late payment is the problem a small business feels most directly in cash flow. Reminders are the only option here that brings users back on their own, and they make a clear paid upgrade. They also reuse what already exists: due dates, `computeInvoiceStatus`, customer contacts and the PDF share and email code. No server is needed. Fix the date bug (D2) first, because reminders depend on correct due dates.

### 30-day roadmap

| Days | Focus | Deliverables |
|---|---|---|
| **1-7** | Blockers | D1-D5, D9 and D11, test suite repaired, Play sandbox test plan started. Start closed testing immediately. **[Verify]** whether your Play account needs a mandatory 14-day test period. |
| **8-14** | Usable invoices | Payment details, regional pack, first-run setup, PDF readability and file names |
| **15-21** | Retention | Payment reminders, finish Drive backup, closed test feedback fixes |
| **22-26** | Monetization | Feature flags, Free and paid plan changes, branded documents, receipts, real Play purchase regression |
| **27-30** | Launch | Reports and CSV if on schedule, otherwise post-launch. Store listing, privacy page, production rollout, then direct outreach to 20-30 target businesses. |

### Quick wins, each under one day

- Fix the UTC date helper and its callers.
- Apply the default tax rate to manual lines.
- Remove `GuardedRecordPayment`.
- Add A4 page dimensions and raise PDF font sizes.
- Rename shared PDFs to the invoice number.
- Hide Log out, Cloud Backup promos and share-link tiles.
- Correct the false email helper text and "Client portal URL".
- Rename "Download PDF" to "View PDF".
- Add Items and Payments to the Dashboard or Settings.
- Show "Remove invoices first" when deleting a customer with invoices.
- Fix `outcomeMessages.test.ts:54`.
- Use "Pricing Method" consistently.
- Default the billing toggle to Yearly.
- Add privacy, terms and support rows to Settings.

### Do not build yet

| Feature | Why not now |
|---|---|
| Stripe, card processing, hosted pay pages | Requires a backend and compliance work. A user-pasted pay link gets most of the value. |
| Client portal or read tracking | Requires hosting and breaks the no-server model |
| Metriqo cloud backend and paid storage | Google Drive covers this at no infrastructure cost |
| Accounts, multi-device sync | Large architecture change, unproven demand |
| Teams, roles, multiple businesses | Not needed for the first 100 customers |
| Expenses, accounting, inventory | Expands the product away from getting invoices paid |
| Peppol or country e-invoicing | Complex and country-specific. **[Verify]** mandates before targeting businesses in affected EU countries. |
| AI features, OCR, voice entry | No evidence they are needed yet |
| Web app | Adds a second product surface |
| iOS | Add after Android proves paid demand, or sooner if early demand clearly requires it |
| Full localization | Fix date, number and tax formats first, then translate based on real demand |
| More pricing methods or templates | Current options already exceed what most new users need |

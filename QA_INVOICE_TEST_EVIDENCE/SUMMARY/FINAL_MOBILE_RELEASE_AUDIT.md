# Metriqo: Final Mobile Release Audit (Android)

**Date:** 2026-11-22 · **Branch:** `dev` (nothing pushed) · **Scope:** fixes for the issues in `INVOICE_QA_REPORT.md`, a full invoice-calculation regression pass, a business-number audit and Android build readiness.

## 1. Summary

The QA run reported no calculation errors. A stricter regression pass found one that it missed: **about 0.3% of invoice lines were charged one cent too little** because of how amounts were rounded. It's fixed, and the engine is now checked against an independent exact-arithmetic reference on 142,000 generated lines and invoices with zero mismatches.

Also fixed:

- a fast double tap on **Save & Issue Invoice** created **two invoices**;
- the dashboard **added amounts in different currencies together**;
- every Android-relevant issue from the QA report (BUG-02, 03, 06, 07, 08, 09, 10, 13).

The unexplained "Couldn't save" (BUG-01) was **not reproduced**, and its cause is **still unconfirmed**. Every path by which a retry could duplicate an invoice is now closed, and the next occurrence will be logged.

All automated tests pass: **319 suites, 2,070 tests** (baseline before changes: 305 suites, 1,893 tests). TypeScript compiles cleanly.

**Recommendation:** suitable for an **internal / closed testing track**. Not yet for production: the native PDF and sharing behaviour has **not been run on an Android device** (§8). Production release should wait for the device checklist in §9.

## 2. Commits (all on `dev`, none pushed)

| Step | Commit | Change |
|---|---|---|
| 1 | none | Audit and baseline only; nothing to commit |
| 2 | `d05667a` | Correct validation messages for invalid line input (BUG-02) |
| 3 | `47d8a46` | Full-precision quantities and unit prices on screen and PDF (BUG-03, BUG-06) |
| 4 | `d4c7511` | Save-failure logging; duplicate-invoice protection (BUG-01, BUG-13) |
| 5 | `aa9712a` | UUID-based business code; code can never change once assigned |
| 6 | `fed5173` | Exact decimal pricing (1-cent rounding bug) and calculation regression suite |
| 6 | `acc38c4` | Dashboard never mixes currencies |
| 7 | `c4827ab` | BUG-07, BUG-08, BUG-09, BUG-10 |
| 8 | `976be2d` | Shared PDFs named after the invoice; page-number failures logged |
| 9 | this report | |

## 3. Bugs fixed

### Found during this pass (not in the QA report)

| Severity | Bug | Fix | Commit |
|---|---|---|---|
| **High** (money) | **One-cent rounding errors.** `Math.round((v + Number.EPSILON) * 100) / 100` rounded binary products. For example, 3 × $333.335 = $1,000.005 exactly, which was charged as $1,000.00 instead of $1,000.01. A 75% discount on $39,183.10 gave $29,387.32 instead of $29,387.33. About 0.3% of random realistic lines were affected (subtotal, discount or tax). | Lines are priced from the exact decimals entered (BigInt), rounded half-up once per value. Invoice totals add whole cents exactly. | `fed5173` |
| **High** (data) | **Double tap issued two invoices.** `isSubmitting` only disables the button after a re-render. Reproduced in a test: two taps created `INV-…-1` and `INV-…-2`. | A synchronous guard blocks the second tap. | `d4c7511` |
| Medium | **A navigation error after a successful save showed "Couldn't save"**, inviting a retry that would save the same invoice again. | Success handling moved out of the save's error path. | `d4c7511` |
| Medium | **Insert committed but read-back failed:** the user was told it failed, and a retry would duplicate it. | The store finds the committed invoice by its unique number and reports success. | `d4c7511` |
| Medium (money) | **Dashboard mixed currencies.** USD and EUR invoices were summed and shown with one symbol. QA used one currency per profile, so it couldn't see this. | Money totals count only the business currency. Legacy invoices with no currency count as the business currency. Other-currency invoices are still listed and counted, with a note. | `acc38c4` |
| Low | Business code from `Math.random()`; a concurrent first read could assign two codes. | See §6. | `aa9712a` |
| Low | Shared PDFs had a random file name on WhatsApp and email. | Shared as `INV-483920-12.pdf`; falls back to the original file if the copy fails. | `976be2d` |

### From the QA report

| QA ID | Fix | Commit |
|---|---|---|
| BUG-01 | Not reproduced; cause unconfirmed (see §7). Logging added, and duplicate-on-retry paths closed. | `d4c7511` |
| BUG-02 | Line-level limit rule no longer runs on fields that failed their own check. Negative numbers say "Quantity can't be negative."; the preview says "Fix the highlighted fields to see the total". Genuine over-limit lines are still rejected. | `d05667a` |
| BUG-03 | Quantities show up to 6 decimals ("86.625 ft²", "1.235 kg"), unit prices up to 4 ("$1.1234"). Display only; totals unchanged. | `47d8a46` |
| BUG-06 | App and PDF share one formatter ("2.5 lb" in both, "60,000 cm³"). | `47d8a46` |
| BUG-07 | PDF unit-price column says "Total price" for Total Item Price lines. | `c4827ab` |
| BUG-08 | Duplicate custom unit selects the existing one and says "Unit already exists". | `c4827ab` |
| BUG-09 | In-app preview: Area/Volume column twice as wide; "swipe sideways" hint. | `c4827ab` |
| BUG-10 | Line preview says "tax", not "VAT". | `c4827ab` |
| BUG-13 | Unexpected save errors are logged (step and error type only). | `d4c7511` |
| BUG-04, 05, 11, 12 | **Web only: not changed**, as instructed. | none |

## 4. Files changed

- **Calculation:**
  - `src/domain/invoice/calculations.ts`
  - `src/domain/invoiceType/calculators.ts` (adds `pricingQuantityFactors`; `derivePricingQuantity` is now their product)
  - new `src/domain/shared/exactDecimal.ts`
- **Display:**
  - new `src/domain/shared/numberDisplay.ts`
  - `src/domain/business/currency.ts` (`formatUnitPrice`)
  - `src/components/invoice/InvoiceLineRow.tsx`
  - `src/components/invoice/InvoiceLineFormFields.tsx`
  - `src/domain/pdf/itemColumns.ts`
- **Validation:** `src/domain/invoice/validation.ts`
- **Saving:**
  - `src/state/invoiceStore.ts`
  - `src/screens/invoice/InvoiceReviewScreen.tsx`
  - new `src/domain/invoice/saveDiagnostics.ts`
- **Business code:**
  - `src/lib/id.ts`
  - `src/data/business/SqliteBusinessRepository.ts`
- **Dashboard:**
  - `src/domain/dashboard/calculations.ts`
  - `src/domain/dashboard/types.ts`
  - `src/state/dashboardStore.ts`
  - `src/screens/dashboard/DashboardScreen.tsx`
- **PDF and units:**
  - `src/components/pdf/PdfLineItemRow.tsx`
  - `src/screens/pdf/InvoicePdfPreviewScreen.tsx`
  - `src/components/shared/UnitOptionPicker.tsx`
  - `src/data/pdf/PdfService.ts`, `ExpoPdfService.ts`, `FakePdfService.ts`
  - new `src/domain/pdf/fileName.ts`
  - `src/state/pdfStore.ts`
- **Tests:**
  - 14 new test files.
  - 3 existing test files updated: two where behaviour intentionally changed (dashboard summary shape, the PDF "Total price" label), and one with an added test (PDF file name in `pdfStore.test.ts`).
  - Test-only oracle: `src/lib/testing/exactDecimalOracle.ts`.

No database schema, migration or architecture changes. No dependencies added.

## 5. Test results

All results below were **actually executed** on this machine (Jest with the jest-expo preset; SQLite tests use the project's real-SQLite test harness).

| Run | Result |
|---|---|
| Baseline, before any change | 305 suites, 1,893 tests: all pass. `tsc --noEmit` clean. |
| Final, after Step 8 | **319 suites, 2,070 tests: all pass.** `tsc --noEmit` clean. |
| `npm run qa:db` / `qa:e2e` / `qa:typecheck` | **Not run:** the `qa/` folder these scripts point to doesn't exist in the repo. |
| Android emulator / device tests | **Not run:** none exist, and this machine has no Android SDK, emulator or `adb`. |

A Jest warning ("a worker process has failed to exit gracefully") appeared in the baseline. It predates this work and doesn't affect results.

### Calculation results (`calculationRegression.test.ts`, 85 tests, all pass)

No expected value comes from the app's own functions. Each is QA's independently computed figure, a hand-worked literal, or the exact BigInt oracle.

| Area | Cases | Result |
|---|---|---|
| All 9 pricing methods (General, Quantity, Service, Weight, Length, Area, Volume, Time, Custom), including Unit Price, Total Item Price, Calculate and Enter Total | 37 QA line cases | pass |
| QA saved invoices: multiple lines, subtotal, discount, tax, grand total (including the 22-line, 100%-discount, €9.999 bn and edited invoices) | 11 invoices | pass |
| Half-cent and large-value rounding (including the bugs found) | 14 | pass |
| Zero, free line, 0/99.99/100% discount, 100% tax, tax after discount, limit values, cross-family units | 12 | pass |
| Payments: partial, full, overpaid, float drift, edit cap | 3 | pass |
| Fuzz vs exact oracle: 7 line kinds × 20,000 lines, random discount and tax | 140,000 lines | **0 mismatches** |
| Fuzz: multi-line invoice totals | 2,000 invoices | **0 mismatches** |
| Save, restart, edit (QA INV-16: $993.60) and duplicate on real SQLite | 4 | pass |
| Dashboard currency separation and store re-totalling | 4 | pass |

Before the fix, the same fuzz found 600 one-cent mismatches in 199,701 lines. A first attempted fix, rounding a cleaned 15-digit value, was rejected after the oracle showed it double-rounded large amounts (34 in 300,000).

**Effect on existing data:** saved invoices are not recalculated. Their line amounts are frozen at save time and only summed. Editing and re-saving an old line that hit a half-cent boundary will correct it by one cent.

## 6. Business number

**Findings:**

- The 6-digit business code (the middle of `INV-483920-12`) was generated with `Math.random()`.
- No UUID-based business-number specification exists anywhere in the repo, its docs or its git history. The only UUID in the app is the RevenueCat install identity.
- The code is generated **once**: when the business row is created, or lazily for rows that predate the column. It is never regenerated on restart or profile edit.
- Invoices store their full number at creation. The PDF prints that stored number, and backup/restore copies the code with the business row.
- Within one install, invoice numbers are unique via the atomic counter and a unique index. The business code itself doesn't affect that.

**Changes:**

- The code is now **derived from a cryptographically random version-4 UUID**: `expo-crypto` on device, Web Crypto elsewhere, never `Math.random`. Its last 48 random bits map onto 100000–999999.
- **The 6-digit format is unchanged**, so existing invoice numbers, previews, PDFs and backups need no migration.
- Every SQLite write now only **fills a missing or empty code** (`coalesce`). No profile, settings, invoice-type or custom-unit save can replace a code, even while racing a backfill.
- Existing codes, including legacy non-numeric ones, are kept byte-for-byte.

**Tested on real SQLite:**

- generated once;
- unchanged after profile and settings edits, custom units, number reservations and a restart;
- legacy `483920` and `ABC123` kept;
- concurrent backfill of a NULL or empty code yields one code.

**Your decision needed:** if "UUID-based" meant using the **full UUID** as the business number, that would put 36 characters into every invoice number. That's a format change, so I didn't make it. A 6-digit code also means two *different* businesses can share a code (1 in 900,000 per pair). That's cosmetic, since numbers only need to be unique within one business.

## 7. Remaining bugs and open items

| Item | Severity | Notes |
|---|---|---|
| BUG-01 root cause | Unknown | Not reproduced. Failures now log one line, `[InvoiceSave] failed at <step>: <error type>: <message>`, visible in `adb logcat` (ReactNativeJS). No customer data, notes or amounts are logged. Watch for it during device testing. |
| Customer screens mix currencies | Medium (display) | Customer Detail, Edit Customer and Customer List totals (`summarizeActivity`) add a customer's invoices regardless of currency. Same class as the dashboard bug. Only affects businesses that changed currency. Not fixed, to keep scope to invoice totals. |
| Calculated area/volume display | Low | Shown to at most 6 decimals. A mismatch on paper would need a unit price above ~$10,000 per unit and an area with more than 6 decimals. |
| Web-only BUG-04, 05, 11, 12 | n/a for Android | Unchanged by instruction. |
| `qa/` test folder missing | Tooling | `package.json` scripts reference it. |

## 8. Not tested (needs a physical Android device)

None of these could be run here (no SDK, emulator or device):

- **PDF generation with Android's print engine:**
  - `expo-print` on Android WebView: layout, fonts, `@page` margins;
  - multi-page breaks and the repeated table header;
  - all 3 templates.
- **Page numbers:** `stampPageNumbers` is unit-tested on generated PDFs, but not on a real Android print output.
- **Sharing:**
  - share sheet, WhatsApp, Gmail/email attachment;
  - the new `INV-….pdf` file name as it appears in WhatsApp;
  - "Preview PDF" (`printAsync`).
- **In-app PDF preview** layout on a small phone (BUG-09 fix).
- **Offline:** invoice creation and PDF generation in airplane mode.
- **Persistence on the device's native `expo-sqlite`:** app kill and restart. Tests use the project's real-SQLite harness, not the device module.
- **Invoice save on device:** first save after a fresh install (the BUG-01 scenario).
- **Other device-only features:** biometric app lock, RevenueCat purchase and restore, logo picker permission.

## 9. Device checklist before production

1. Fresh install, then create the business, then the first invoice (repeat 3×). Check that no "Couldn't save" appears, or capture `logcat` if it does.
2. Double-tap Save. Exactly one invoice should be created.
3. Create invoices for 3 × $333.335 (expect **$1,000.01**) and 10.5 × 8.25 ft at $3.99 (expect "86.625 ft²", **$345.63**).
4. Generate a PDF with 22+ lines in each template. Check the page breaks, page numbers and that totals match the Detail screen.
5. Share by WhatsApp and by email. The attachment should be named `INV-<code>-<n>.pdf` and open correctly.
6. Use airplane mode: create, save, generate the PDF, then kill and reopen the app. Data and totals should be unchanged.
7. Edit an invoice and duplicate one. Record, edit and delete payments, and check the remaining balance.
8. Change the business currency with invoices present. The dashboard should note the excluded invoices.

## 10. Android build

**Built successfully** on EAS Build (cloud), because this machine has no Android SDK.

| | |
|---|---|
| Status | FINISHED |
| Profile | `production` (Android App Bundle) |
| Version | 1.0.4, **versionCode 12** (auto-incremented from 11) |
| Source | `dev` at `976be2d` |
| Signing | Existing remote keystore on EAS ("Build Credentials 7_bxyAYrvX", default) |
| Environment | EAS `production` variables, including RevenueCat keys, plan limits and `METRIQO_SUPPORT_EMAIL` |
| Build page | https://expo.dev/accounts/mubashiraziz39/projects/metriqo-invoice/builds/baa6eaf9-fe31-4e25-8ba1-a792124c8eb7 |
| AAB | https://expo.dev/artifacts/eas/iFfGMznpI4ZWN-cXrdLIUFXU7vcTxCUJAZ-h4acU7b0.aab |

The AAB was **built but not installed or run**. To test it, upload it to a Play Console internal-testing track, or convert it with `bundletool`, then work through the §9 checklist. It was not submitted to any store.

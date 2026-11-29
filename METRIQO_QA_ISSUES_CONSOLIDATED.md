# Metriqo: Consolidated QA Issue List

**Date:** 2026-11-29 · **Code baseline:** branch `dev` @ `f6f82ba`, plus the uncommitted `app.json` 1.0.8 bump · **Purpose:** one de-duplicated fix list, ordered by severity.

## How to use this list

- Every issue appears **once**. When several reports describe the same defect, they're merged, and the **Sources** line gives all the original IDs.
- Severity scale:
  - **CRITICAL:** wrong money shown, or data corruption.
  - **HIGH:** data loss, a core action unusable, or a release blocker.
  - **MEDIUM:** wrong behaviour that has a workaround.
  - **LOW:** cosmetic, wording or minor UX.
- **(web)** means the issue exists in the web build only.
- Paths are relative to the repo root. Line numbers are from the reports and were spot-checked against the current code.
- Issues already fixed are **not** listed as issues. They're in Appendix A, so nobody re-opens them.

### Material inspected

| Location | What it is |
|---|---|
| `qa/evidence/REPORT.md`, `results.json`, `results.md`, 487 screenshots, 24 PDFs (`.html` / `.txt`), 163 console logs | Playwright full QA run, 2026-11-29 (IDs **QA-01…14**, **O-1…6**) |
| `QA_CHROME_FULL_EVIDENCE/REPORT.md`, `NOTES.md`, 144 screenshots | Claude in Chrome exploratory run, 2026-11-29 (IDs **CH-01…23**) |
| `QA_INVOICE_TEST_EVIDENCE/` (report, test cases, screenshot index, `SUMMARY/`, raw results, 20 PDFs) | Invoice/pricing QA, 2026-11-22 (IDs **BUG-01…13**), plus the Final Mobile Release Audit |
| Repo root: `METRIQO_FEATURE_AUDIT.md`, `METRIQO_FORM_VALIDATION_AUDIT.md`, `METRIQO_AUTH_REVENUECAT_AUDIT.md`, `UUID and random-number audit.md`, `ACCOUNT_ISOLATION_AND_DELETION_REPORT.md`, `GOOGLE_SIGNIN_IMPLEMENTATION_REPORT.md`, `METRIQO_FINAL_RELEASE_TEST_FLOW.md`, `METRIQO_FINAL_DEVICE_TEST_PLAN.md`, `METRIQO_FIX_REPORT.pdf`, `METRIQO_TEST_CHECKLIST.xlsx`, `IMPLEMENTATION_STATUS.md`, design docs | Earlier audits (IDs such as **D1…D11**, Form **C-/H-/M-**). Every item was re-checked against the current code. |

### Summary

| Severity | Count | IDs |
|---|---|---|
| CRITICAL | 1 | C-01 |
| HIGH | 6 | H-01 … H-06 |
| MEDIUM | 24 | M-01 … M-24 |
| LOW | 38 | L-01 … L-38 |
| **Total** | **69** | |

Every calculation test passed in every run: all 9 pricing methods, rounding, discount and tax, limits, payments, edit, duplicate, and Dashboard per-currency totals. The money engine itself is sound. C-01 is about **how totals are aggregated and labelled on other screens**.

---

## CRITICAL

### C-01 · CRITICAL · Customer, invoice-list and payment screens add different currencies together

- **Where:**
  - Customers list "Total outstanding" and the per-customer balances.
  - Customer Detail ("Total invoiced", "Paid to date", "% collected").
  - Invoices list "Total Outstanding" card.
  - Payment History total and monthly subtotals.
  - Every payment row.
- **Repro:**
  1. Create USD invoices (outstanding $2,199.58).
  2. Settings → Currency → EUR.
  3. Create an invoice for €91.00.
  4. Open Customers.
- **Expected:** balances are per currency and never summed, or filtered to the display currency with a note, the way the Dashboard does it ("1 invoice in other currencies isn't included").
- **Actual:**
  - Customers list shows **€2,290.58** (2,199.58 USD + 91.00 EUR).
  - USD customer balances are relabelled in €.
  - Customer detail shows **€142.39** (= $51.39 + €91.00).
  - Payment amounts are always formatted in the *business* currency, not the invoice's currency.
- **Cause:**
  - [CustomerListScreen.tsx:90](src/screens/customer/CustomerListScreen.tsx#L90) sums `b.outstanding` across all invoices.
  - [activity.ts:38-48](src/domain/customer/activity.ts#L38-L48) (`summarizeActivity`) sums amounts regardless of currency.
  - [InvoiceListScreen.tsx:116-119](src/screens/invoice/InvoiceListScreen.tsx#L116-L119) does the same.
  - [PaymentHistoryScreen.tsx:51-52](src/screens/payment/PaymentHistoryScreen.tsx#L51) and [PaymentListRow.tsx:51](src/components/payment/PaymentListRow.tsx#L51) use `useFormatMoney()`, which is the business currency.
- **Fix:**
  - Group every aggregate by `invoice.currency`, or filter to the business currency and show an "N invoices in other currencies" note. Reuse the Dashboard's `inTotals` logic from `domain/dashboard/calculations.ts`.
  - Format each row with its own invoice currency.
  - Add Jest tests with a customer that has both USD and EUR invoices.
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_C16_06_customers_list_mixed_currency_eur.jpg`, `FAIL_C16_07_customer_detail_mixed_currency.jpg`, `FAIL_C16_08_customer_detail_rows.jpg`
- **Sources:**
  - CH-01.
  - Final Mobile Release Audit §7 ("Customer screens mix currencies", left unfixed).
  - Feature Audit D10.
  - Device Test Plan open item 2.
  - Root-audit re-check (invoice list and payment screens).
- **Related:** L-10 (Dashboard status counts).

---

## HIGH

### H-01 · HIGH · Saving the Business profile after an app restart wipes the owner name and social links

- **Platforms:** all. The logic isn't web-specific; it was reproduced on web in two separate runs.
- **Repro:**
  1. Settings → Business profile.
  2. Set Owner, WhatsApp and Facebook, then Save.
  3. Restart the app.
  4. Open Settings → Business profile. Owner and the social fields are blank.
  5. Change only Phone and Save.
- **Expected:** owner and social links are kept.
- **Actual:** `business.owner_name = null` and the `social_link` table is emptied. The data is lost silently. (The Digital card still shows it until the save.)
- **Cause:** [EditBusinessScreen.tsx:48-58](src/screens/business/EditBusinessScreen.tsx#L48-L58) never loads the card store. Its comment assumes the Business hub or Digital card screen already did, but Settings → Business profile ([SettingsScreen.tsx:89](src/screens/settings/SettingsScreen.tsx#L89), [:115](src/screens/settings/SettingsScreen.tsx#L115)), [BusinessSettingsScreen.tsx:36](src/screens/business/BusinessSettingsScreen.tsx#L36) and the "add your business details first" redirect all open it directly. The form starts from `card = null` and saves the blanks.
- **Fix:** load both stores in `EditBusinessScreen` on mount (or when they're not `ready`), and disable Save until `bothLoaded`. Add an RTL test: open the form directly after a fresh store and confirm a save keeps the owner and social links.
- **Evidence:** `qa/evidence/screenshots/FAIL_A2_04_01_form_after_restart.png`, `FAIL_A2_03_02_after_reload.png`; `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_A2_07_after_reload_owner_blank_logo_broken.jpg`, `FAIL_A2_08_after_reload_social_blank.jpg`
- **Sources:** QA-01 (tests A2-03, A2-04); CH A2-07.

### H-02 · HIGH (web) · Every confirmation dialog is a dead button on web

- **What:** react-native-web's `Alert.alert` does nothing. Every action behind a confirmation does nothing on web, and shows no message.
- **Dead actions:**
  - Delete customer
  - Delete item
  - Remove invoice line
  - Change pricing method when the invoice has lines
  - Cancel invoice
  - Delete invoice
  - Delete payment
  - Backup "keep a copy" prompt
  - Restore backup
- **Code:** `Alert.alert` in:
  - [CustomerListScreen.tsx:143](src/screens/customer/CustomerListScreen.tsx#L143)
  - [ItemListScreen.tsx:131](src/screens/item/ItemListScreen.tsx#L131)
  - [CreateInvoiceItemsScreen.tsx:114](src/screens/invoice/CreateInvoiceItemsScreen.tsx#L114) and [:149](src/screens/invoice/CreateInvoiceItemsScreen.tsx#L149)
  - [InvoiceDetailScreen.tsx:155](src/screens/invoice/InvoiceDetailScreen.tsx#L155) and [:184](src/screens/invoice/InvoiceDetailScreen.tsx#L184)
  - `EditPaymentScreen.tsx`
  - [BackupScreen.tsx:170](src/screens/backup/BackupScreen.tsx#L170) and [:201](src/screens/backup/BackupScreen.tsx#L201)
- **Fix:** add one cross-platform `confirm()` helper (`window.confirm` or an in-app modal on web) and use it at all call sites. The logic behind each dialog works when the button is pressed (verified with a test-browser shim).
- **Severity note:** High only if web is a release target. Native is unaffected.
- **Evidence:** `qa/evidence/screenshots/FAIL_A12_05_01_dead_Delete_customer.png`, `FAIL_A12_05_02_dead_Cancel_invoice.png`, `FAIL_A12_05_05_dead_Remove_line.png`; Chrome `FAIL_A4_14_delete_dead_button.jpg`, `FAIL_A6_10_remove_line_dead.jpg`, `FAIL_A6_18_cancel_invoice_dead.jpg`
- **Sources:** QA-02 (A12-05); CH A1-07, A4-08, A6-08, A6-09; Fix Report BUG-01/15/17 (web dialogs).

### H-03 · HIGH (web) · PDF actions on web freeze the tab, and there's no PDF output on web

- **What:**
  - Invoice Detail → "Share PDF" or ⋮ → "Download PDF" calls `expo-print`'s web `printToFileAsync`, which is just `window.print()`. Chrome opens a print dialog *for the app page*, the renderer blocks, the preview never appears, and recovering needs a reload.
  - Share and WhatsApp fail with `navigator.share: Invalid URL`. File naming fails with `expo-file-system.makeDirectoryAsync is not available on web`.
- **Code:** [ExpoPdfService.ts:19-49](src/data/pdf/ExpoPdfService.ts#L19), [pdfStore.ts:161](src/state/pdfStore.ts#L161), `node_modules/expo-print/build/ExponentPrint.web.js:11-12`.
- **Fix:** on web, either hide Share/Download PDF with a "PDF is available in the mobile app" message, or render the invoice HTML in an iframe or new window and print from there. Add a test that the web PdfService never calls `window.print` without a user gesture.
- **Evidence:** Chrome run log (tab unresponsive for over 60 s); `QA_INVOICE_TEST_EVIDENCE/PDF/PDF_00_BLOCKED_Web_PDF_Screen_Couldnt_Create_PDF.png`; console logs `qa/evidence/console/A8_0*.log`.
- **Sources:** CH-02; BUG-05; PDF-01/02/03 (blocked); C24-BUG05.

### H-04 · HIGH (release gate) · Native-only features have never been verified on a real device

- **Not verified anywhere:** none of the QA runs could execute these (web only, no Android SDK):
  - native `expo-print` PDF: layout, A4/Letter, multi-page, repeated header, all 3 templates;
  - page numbers (`stampPageNumbers`);
  - Share, WhatsApp and email attachment, including the `INV-…pdf` file name;
  - Preview / print;
  - Google Sign-In;
  - per-account data isolation, with a second account refused;
  - Google Drive backup and auto-backup;
  - RevenueCat purchase and restore;
  - biometric App Lock;
  - logo picker permissions;
  - offline (airplane mode) create, save and PDF;
  - app kill and restart on native `expo-sqlite`;
  - the first save on a fresh install (see M-21).
- **Fix:** run `METRIQO_FINAL_DEVICE_TEST_PLAN.md` / `METRIQO_FINAL_RELEASE_TEST_FLOW.md` on a Play internal-testing build before production, and capture `adb logcat` (look for `[InvoiceSave]` and `[PDF]` lines). Note: `METRIQO_TEST_CHECKLIST.xlsx` has all 42 rows still "Not Started".
- **Sources:** Playwright blocked rows (A8-06…09, A10-03, A11-03/06/07/08, C24-PDF02/03/28); Chrome §6; Invoice QA §10; Final Mobile Release Audit §8–9 ("internal track only, not production").

### H-05 · HIGH (release blocker) · No privacy policy or terms; Play account-deletion page and Data safety form not done

- **What:**
  - No privacy policy or terms link exists anywhere in `src/screens` or `src/components`.
  - Google Play requires a privacy policy URL, a public account-deletion web page (the app uses Google Sign-In and offers deletion by email request) and a completed Data safety form.
  - The policy should disclose that backups are plain JSON on the device and in Drive (L-36).
- **Fix:** publish a privacy policy, terms and a deletion page; link them in Settings → Help/Account; fill in the Play Console Data safety section.
- **Sources:** Google Sign-In report §7, §9; Account Isolation report §5; Release Test Flow 14.1–14.3.

### H-06 · HIGH · Google Drive backup isn't configured for release builds

- **What:**
  - `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` is missing from `.env` and `.env.example`. Without it, Drive sign-in throws "not configured" ([ExpoGoogleDriveBackupService.ts:276](src/data/backup/googleDrive/ExpoGoogleDriveBackupService.ts#L276)).
  - The redirect depends on Android's "Custom URI scheme" OAuth option, which Google is phasing out ([expoDriveRuntime.ts:22-39](src/data/backup/googleDrive/expoDriveRuntime.ts#L22-L39)).
  - eas.json `preview` and `production` don't name an `environment`, so confirm the variables actually reach the builds.
- **Fix:** add the variable to EAS (`eas env:list`) and `.env.example`, or move Drive authorization onto the native Google Sign-In that's already integrated (Drive scope). Verify on device (H-04).
- **Sources:** Auth/RevenueCat audit §5; Auto Backup Architecture/Implementation; root-audit re-check.

---

## MEDIUM

### M-01 · MEDIUM · A failed invoice save permanently uses up the invoice number

- **Repro:** force the DB insert to fail once → "Couldn't save" → retry.
- **Expected:** saved as `INV-01`, with no gap.
- **Actual:** saved as `INV-02`; `INV-01` never exists.
- **Cause:** [invoiceStore.ts:208](src/state/invoiceStore.ts#L208) reserves the number (a committed write) before the insert, and a failed insert doesn't release it.
- **Fix:** reserve the number inside the insert transaction, or release or reuse it on failure. Gaps can matter for tax records.
- **Evidence:** `qa/evidence/screenshots/FAIL_C24_BUG13_01_forced_failure.png`, `qa/evidence/console/C24_BUG13.log`
- **Sources:** QA-03 (C24-BUG13); Fix Report BUG-13 ("a failed save can still skip a number").

### M-02 · MEDIUM · Saving Invoice Settings or the Business profile writes back a stale "next invoice number"

- **What:**
  - `saveInvoiceSettings` and `saveProfile` write `input.nextInvoiceNumber`, which comes from a form value seeded from a store that's loaded once and isn't refreshed after invoices are created. Saving those forms can move the counter **backwards**.
  - `reserveNextInvoiceNumber()` skips numbers that are still in use, so saves don't fail. But numbers of **deleted** invoices can be re-issued, and the "Next invoice" preview shows a stale value.
- **Code:**
  - [SqliteBusinessRepository.ts:194](src/data/business/SqliteBusinessRepository.ts#L194) and [:251](src/data/business/SqliteBusinessRepository.ts#L251)
  - [formMapping.ts:49,64,88](src/domain/business/formMapping.ts#L49)
  - [combinedForm.ts:41,61](src/domain/business/combinedForm.ts#L41)
  - [InvoiceSettingsScreen.tsx:72-77,138-148](src/screens/business/InvoiceSettingsScreen.tsx#L72)
- **Fix:** never write `next_invoice_number` outside `reserveNextInvoiceNumber()`, and drop it from both save inputs. Refresh the settings store after `invoiceStore.create`.
- **Note:** confirm with a test before fixing: create 3 invoices, delete INV-03, save Invoice Settings, then create another invoice and check whether INV-03 is re-issued.
- **Sources:** Form Validation Audit C-1 (re-assessed; the original "saves will fail" claim doesn't hold because of the skip loop).

### M-03 · MEDIUM · Customer Detail shows stale data after an edit

- **Repro:** Customer Detail → Edit → change phone, clear email → Save.
- **Actual:** the toast says saved, but Detail still shows the old phone and email. The list is correct, and reopening Detail fixes it. Reproduced 2/2.
- **Cause:** [CustomerDetailScreen.tsx:72-100](src/screens/customer/CustomerDetailScreen.tsx#L72-L100) loads in `useEffect([customerId])` only.
- **Fix:** reload on focus (`useFocusEffect`) or subscribe to the store.
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_A4_08_detail_stale_after_edit.jpg`, `FAIL_A4_10_detail_stale_after_edit_2.jpg`
- **Sources:** CH-03.

### M-04 · MEDIUM · Wrong currency symbol after changing the business currency

- **Repro:** Settings → Currency → EUR → New Invoice → add a line.
- **Actual:**
  - The line editor shows "$ 45.50" and the preview "$91.00", while Review, Detail and Dashboard show €91.00.
  - After switching back to USD, the Settings currency row and some icons keep showing € until a reload.
- **Cause (likely):** the currency context isn't refreshed after the settings save ([InvoiceLineFormFields.tsx:293](src/components/invoice/InvoiceLineFormFields.tsx#L293), `useCurrencyCode()`).
- **Fix:** refresh `currencyContext` on settings save, or derive it from the store.
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_C16_02_line_editor_dollar_on_eur_invoice.jpg`
- **Sources:** CH-04.

### M-05 · MEDIUM · Invoice type selection and Custom fields overwrite each other

- **Actual:**
  - Saving the Custom field set also silently makes Custom the default type. The toast only says "Custom invoice fields saved".
  - Picking any other type saves `customFieldKeys: []`, so the Custom field set is wiped.
- **Code:** [CustomInvoiceTypeScreen.tsx:121](src/screens/invoiceType/CustomInvoiceTypeScreen.tsx#L121) (`invoiceTypeId: 'custom'`), [InvoiceTypeSelectionScreen.tsx:66](src/screens/invoiceType/InvoiceTypeSelectionScreen.tsx#L66) (`customFieldKeys: []`).
- **Fix:** keep `customFieldKeys` when selecting another type; don't change the default when saving Custom (or say so clearly).
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_A3_12_custom_fields_wiped.jpg`, `UX_A3_08_custom_save_switches_default.jpg`
- **Sources:** CH-05.

### M-06 · MEDIUM · Invoice line rows don't show discount or tax, so their numbers don't multiply out

- **Actual:** "1 × $100.00 … **$94.50**" and "1 × $10.05 … **$9.18**" appear on the line list, Review and Detail. The line-editor preview does show the discount and tax.
- **Fix:** add "−10% · +5% tax" (or net + tax) to the row subtitle. Check that the PDF rows already show per-line discount and tax (they do, per the Invoice QA report §6).
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/DISPLAY_C05_row_1x100_equals_94.50.jpg`
- **Sources:** CH-06.

### M-07 · MEDIUM · The Items list rounds unit prices (1.1234 → "$1.12")

- **Cause:** [ItemListRow.tsx:85](src/components/item/ItemListRow.tsx#L85) uses `formatMoney(item.defaultPrice)`.
- **Fix:** use `formatUnitPrice`, as the line editor does.
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_C11_items_list_price_rounded.png`
- **Sources:** CH-07 (Playwright C12 "Items" checked the invoice line list, not the catalog).

### M-08 · MEDIUM · Price fields start at "0", so an invoice can be issued for 0.00 by accident

- **What:** new invoice lines and new items prefill unit price `0`, so the "required" rule never fires.
- **Code:** [invoice/types.ts:157](src/domain/invoice/types.ts#L157), [invoice/formMapping.ts:33](src/domain/invoice/formMapping.ts#L33), `item/types.ts:69`, `item/formMapping.ts:13`.
- **Fix:** start price fields blank and require a value. Optionally confirm a deliberate 0.
- **Sources:** Form Validation Audit C-2.

### M-09 · MEDIUM · A decimal comma ("12,50") is rejected in every number field

- **What:** every number field uses `/^\d+(\.\d+)?$/` and nothing converts `,` to `.`. Users whose keyboards use a decimal comma can't enter fractions without switching keyboards.
- **Code:** [numericLimits.ts:43](src/domain/shared/numericLimits.ts#L43), [invoice/validation.ts:38](src/domain/invoice/validation.ts#L38), [payment/validation.ts:74](src/domain/payment/validation.ts#L74).
- **Fix:** normalise a single `,` to `.` before validating. Keep rejecting a thousands separator like "1,000" with a clear hint (L-19).
- **Sources:** Form Validation Audit H-2; Device Test Plan open item 3 / step 19.3 (marked as a blocker there).

### M-10 · MEDIUM · Deleting an invoice silently deletes its recorded payments

- **What:**
  - `payment.invoice_id` is `onDelete: 'cascade'`.
  - The confirmation only says "This cannot be undone." and never mentions payments.
  - Delete is offered even for paid and cancelled invoices.
- **Code:** [schema.ts:336-338](src/data/db/schema.ts#L336-L338), [InvoiceDetailScreen.tsx:184-186](src/screens/invoice/InvoiceDetailScreen.tsx#L184-L186).
- **Fix:** block Delete when payments exist (direct the user to Cancel instead), or state the payment loss explicitly in the dialog.
- **Sources:** Feature Audit §1.2 ("hard delete only"); root-audit re-check.

### M-11 · MEDIUM · App Lock can be turned on without a test unlock, so a user can lock themselves out

- **What:** the toggle saves immediately ([SecurityScreen.tsx:107](src/screens/settings/SecurityScreen.tsx#L107)). Unlocking needs `authenticate()` to succeed ([appLockStore.ts:51-56](src/state/appLockStore.ts#L51-L56)), and there's no fallback.
- **Fix:** require one successful authentication, and check that biometrics or a device passcode is enrolled, before saving "on". Not verified on a device (H-04).
- **Sources:** Form Validation Audit H-4.

### M-12 · MEDIUM · A 0.00 invoice is never "Paid" and becomes "Overdue" forever

- **What:** [status.ts:35](src/domain/invoice/status.ts#L35) needs `grandTotal > 0` to count as paid, and a payment must be greater than 0. A free or 100%-discount invoice (a valid case, C15) can never be settled.
- **Fix:** treat `grandTotal <= 0` as paid/settled.
- **Sources:** Device Test Plan open item 6.

### M-13 · MEDIUM · Customer "Overdue" and "Outstanding" use whole-invoice amounts, so they disagree with the Dashboard

- **What:**
  - The customer overdue figure adds **full invoice totals**, while the Dashboard adds only the unpaid part ($650 vs $500 in CP-13.2).
  - "Outstanding" is `totalBilled − totalPaid`, so an overpayment on one invoice cancels a balance on another.
- **Code:** [activity.ts:40-48](src/domain/customer/activity.ts#L40-L48).
- **Fix:** sum each invoice's own remaining balance. Fix together with C-01, since it's the same function.
- **Sources:** Device Test Plan open item 1.

### M-14 · MEDIUM · Future payment dates are accepted

- **Code:** [PaymentFormFields.tsx:112](src/components/payment/PaymentFormFields.tsx#L112) sets `maximumDate={null}`, and `payment/validation.ts` checks only the earliest date.
- **Fix:** cap the date at today in both the picker and the schema.
- **Sources:** Form Validation Audit H-3.

### M-15 · MEDIUM · Editing a paid or part-paid invoice can push its total below what's already been paid

- **What:** [invoiceStore.ts:254-262](src/state/invoiceStore.ts#L254-L262) only checks numeric limits on update. The result is a negative remaining balance or a wrong status, with no warning.
- **Fix:** warn or block when the new grand total is less than `amountPaid`.
- **Sources:** Form Validation Audit H-5.

### M-16 · MEDIUM · Duplicating an invoice drops the due date but keeps the "Net N" terms

- **Repro:** INV-05 (Net 15, due Dec 14) → Duplicate.
- **Actual:** the due date is empty ("Select a date") while Terms say "Net 15". Changing the issue date doesn't move the due date either.
- **Cause:** `invoiceDraftStore.startDuplicate` sets `dueDate: null` and copies `terms` ([invoiceDraftStore.ts:129-131](src/state/invoiceDraftStore.ts#L129-L131)).
- **Fix:** recompute the due date from the default payment terms (issue date + N).
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/C15_duplicate_inv06_154_no_due.jpg`
- **Sources:** CH-08; Form Validation Audit M-4 (duplicate part).

### M-17 · MEDIUM · The due-date picker can't go before today and can't be cleared

- **What:**
  - `minimumDate={new Date()}` means back-dated invoices can't get a correct due date, and re-picking on an older invoice is blocked.
  - `DateField` has no "clear" control.
- **Code:** [InvoiceDetailsFormFields.tsx:56](src/components/invoice/InvoiceDetailsFormFields.tsx#L56), [DateField.tsx](src/components/shared/DateField.tsx).
- **Fix:** use the invoice date as the minimum, and add a Clear button.
- **Sources:** Form Validation Audit M-4.

### M-18 · MEDIUM (web) · No due-date calendar on web

- **What:** the Due date field opens a sheet with only "Done". The console shows `DateTimePicker is not supported on: web`.
- **Workaround:** Payment terms (Net N) sets the due date correctly.
- **Code:** [DateField.tsx:113-136](src/components/shared/DateField.tsx#L113-L136).
- **Fix:** add an `<input type="date">` branch for web.
- **Evidence:** `qa/evidence/screenshots/FAIL_C24_BUG04_01_due_date_sheet.png`, `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_A6_04_due_date_no_calendar_web.jpg`, `QA_INVOICE_TEST_EVIDENCE/FAIL/FAIL_INV-04_Web_Due_Date_Picker_Renders_No_Calendar.png`
- **Sources:** QA-04; BUG-04; CH A6-04.

### M-19 · MEDIUM (web) · Local backup export fails on web

- **Actual:** "Export failed — App storage is not available on this device." So web has no backup or restore through the UI. Restore was verified at repository level only.
- **Code:** [ExpoLocalBackupFileStore.ts:16](src/data/backup/files/ExpoLocalBackupFileStore.ts#L16).
- **Fix:** add a web file store (download a Blob, restore from a file input), or hide Backup on web with an explanation.
- **Evidence:** `qa/evidence/screenshots/FAIL_A10_01_01_after_export.png`
- **Sources:** QA-05 (A10-01); Fix Report (web backup).

### M-20 · MEDIUM · Placeholder and "coming soon" purchase UI is visible to users

- **Where:**
  - Settings "Cloud backup · COMING SOON" row.
  - Cloud Backup screen: "Disabled", but with an active "Upgrade storage" button.
  - Upgrade Storage screen: says "this screen is a placeholder for a future subscription", has an active **"Upgrade to Plus"** button, shows "5120.0 MB" / "250.0 MB", and claims "AES-256-GCM".
  - Account screen: a "Metriqo Plus — Coming soon" card that's bright white in dark mode.
- **Code:** [CloudBackupScreen.tsx:87,159](src/screens/cloudBackup/CloudBackupScreen.tsx#L87), [SettingsScreen.tsx:187](src/screens/settings/SettingsScreen.tsx#L187).
- **Fix:** hide these behind a release flag. The Release Test Flow (11.9) and Feature Audit D9 expect no fake UI.
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/UX_A10_03_upgrade_storage_placeholder.jpg`, `UX_A10_07_account_plus_card_light_in_dark.jpg`
- **Sources:** CH-10; Feature Audit (Cloud Backup / Upgrade Storage).

### M-21 · MEDIUM (unconfirmed) · Intermittent first-save failure and ignored Save taps

- **What:**
  - **BUG-01:** one "Couldn't save" on the very first invoice save of a fresh install (2026-11-22). Not reproduced since, including in the C24 regression.
  - **O-1:** under parallel load, a Save tap was occasionally ignored with no message (Edit Business, Review, New Customer). It happened 2 times in the final run, 0/9 in isolation, and once in Chrome on a tab tap.
- **Status:** logging was added (`[InvoiceSave] failed at <step>: …`, commit `d4c7511`), and duplicate-on-retry paths are closed. The root cause is still unknown.
- **Fix:** watch for it on a slow device during H-04 and capture `adb logcat`. If an ignored tap reproduces, check the `isSubmitting` / synchronous guard and whether the keyboard dismissal swallows the first press.
- **Evidence:** `QA_INVOICE_TEST_EVIDENCE/FAIL/FAIL_INV-01_General_Attempt1_Review_Before_Failed_Save.png`, `qa/evidence/screenshots/FAIL_A8_01_compact_01_ignored_tap_save_customer_360.png`
- **Sources:** BUG-01; O-1; Final Mobile Release Audit §7.

### M-22 · MEDIUM (latent) · Item tax: "Exempt" isn't stored as exempt, and the item form ignores the default tax

- **What:**
  - "Exempt" stores `null` ([ItemFormFields.tsx:44](src/components/item/ItemFormFields.tsx#L44)), and the line snapshot does `item.taxRate ?? defaultTaxRate` ([snapshot.ts:68](src/domain/invoice/snapshot.ts#L68)). An exempt catalog item would be **charged the default tax**.
  - The item form defaults to "Exempt" and doesn't pre-fill the Settings default tax.
- **Status:** latent today, because catalog → invoice is hidden (L-15). It becomes a **CRITICAL** wrong-tax bug the moment the catalog button is enabled.
- **Fix:** store Exempt explicitly (e.g. `0` with an `exempt` flag), separate from "not set". Pre-fill the default tax on new items.
- **Sources:** Form Validation Audit §6/§13; Chrome NOTES (item form tax presets).

### M-23 · MEDIUM · PDFs are US Letter only, with 7.5–8 px body text

- **Code:** no page width or height in `printToFileAsync` ([ExpoPdfService.ts:44-49](src/data/pdf/ExpoPdfService.ts#L44-L49)); font sizes at [renderInvoiceHtml.ts:51,57,79-80](src/domain/pdf/renderInvoiceHtml.ts#L51).
- **Fix:** add an A4/Letter setting (A4 by default outside the US) and raise body text to at least 9–10 pt. The Release Test Flow sign-off requires this to be fixed or accepted in writing.
- **Sources:** Feature Audit D7.

### M-24 · MEDIUM · The business-card QR code and "Share card" send a `metriqo://` link that opens nothing

- **What:** `LocalShareLinkService` builds `Linking.createURL('card/…')`, and `App.tsx` has no linking config. Scanning it on a phone without the app, or even with it, does nothing useful. (CH-13 covers the misleading wording; this item is the broken link itself.)
- **Code:** `LocalShareLinkService.ts`, [QRCodeScreen.tsx:64](src/screens/businessCard/QRCodeScreen.tsx#L64), [ShareCardScreen.tsx:44](src/screens/businessCard/ShareCardScreen.tsx#L44).
- **Fix:** encode a vCard in the QR (the encoder already exists in `domain/businessCard/qrPayload.ts`), and share text plus a `.vcf` file.
- **Sources:** Feature Audit §1.2 (vCard row) and D3; UUID audit §5.

---

## LOW

### L-01 · LOW · "Amounts are too large to preview" shown for a precision error

Unit price `1.12345` or weight `1.1234567` gives the correct field error ("at most 4/6 decimal places"), but the preview says "Amounts are too large to preview". Show "Fix the highlighted fields to see the total", as the other invalid inputs do. **Code:** [InvoiceLineFormFields.tsx:409](src/components/invoice/InvoiceLineFormFields.tsx#L409). **Evidence:** `qa/evidence/screenshots/FAIL_C18_e_01_rejected.png`, `FAIL_C18_f_01_rejected.png`, Chrome `FAIL_QA06_5dp_too_large_preview.jpg`. **Sources:** QA-06 (C18-e/f); remnant of BUG-02.

### L-02 · LOW · The Instagram "Handle" field only accepts URLs, and stores handles as a bogus link

- The label says "Instagram Handle" and the placeholder `@username`, but `@qa_handle` is rejected with "Enter a valid Instagram URL."
- `qa.handle` is stored as `https://qa.handle`, a dead link on the card.
- **Fix:** accept `@handle` / `handle` and build `https://instagram.com/<handle>`.
- **Code:** [businessCard/validation.ts:81](src/domain/businessCard/validation.ts#L81).
- **Evidence:** `qa/evidence/screenshots/FAIL_A2_05_01_final.png`, Chrome `FAIL_A2_04_instagram_handle_rejected.jpg`.
- **Sources:** QA-07; CH A2-04; Form Validation Audit H-1.

### L-03 · LOW · PDF title-casing changes mixed-case words ("iPad" → "IPad")

Only capitalise words that are entirely lower-case. **Code:** [capitalizeWords.ts](src/domain/shared/capitalizeWords.ts), used in [buildInvoicePdfData.ts:48-74](src/domain/pdf/buildInvoicePdfData.ts#L48-L74). **Evidence:** `qa/evidence/pdf/A8_04_capitalisation.pdf`. **Sources:** QA-08.

### L-04 · LOW (web) · Logo missing from the PDF and lost after a restart on web

- [fileToDataUri.ts:30](src/lib/fileToDataUri.ts#L30) reads the logo with expo-file-system (not available on web) and silently returns null, so the PDF HTML has no `<img>`.
- Web stores the logo as a temporary blob URI, so after a reload the tile is blank (`net::ERR_FILE_NOT_FOUND`) but "Remove logo" is still shown.
- **Native:** not verified (H-04).
- **Evidence:** `qa/evidence/pdf/A8_05_logo.html`, `qa/evidence/screenshots/FAIL_A8_05_01_preview_logo.png`.
- **Sources:** QA-09; CH A2-08; Fix Report BUG-14.

### L-05 · LOW (web, accessibility) · Selected and checked states aren't exposed to screen readers

react-native-web 0.21 ignores `accessibilityState`, so 30 controls (bottom tabs, theme/template/payment-method radios, custom-field checkboxes) have no `aria-selected` or `aria-checked`. Pass `aria-selected` / `aria-checked` (or `role` + `aria-*`). **Code:** e.g. [MainTabBar.tsx:84](src/navigation/MainTabBar.tsx#L84), [FieldToggleRow.tsx:47](src/components/invoiceType/FieldToggleRow.tsx#L47). **Sources:** QA-10 (A12-03).

### L-06 · LOW (web) · Nested `<button>` hydration error in invoice line rows

The edit and delete buttons sit inside a pressable row. It's the only real console error in the whole run (120 occurrences). **Code:** [InvoiceLineRow.tsx:79-126](src/components/invoice/InvoiceLineRow.tsx#L79-L126). **Fix:** make the row a non-button container, or move the actions outside the pressable. **Sources:** QA-11; BUG-12 (still open); F-08.

### L-07 · LOW · The "Notes & Payment Terms" toggle on Review is only 20 px tall

Minimum 24 px, recommended 44 px. **Code:** [InvoiceReviewScreen.tsx ~292](src/screens/invoice/InvoiceReviewScreen.tsx#L292). **Evidence:** `qa/evidence/screenshots/FAIL_A12_04_01_final.png`. **Sources:** QA-12.

### L-08 · LOW · Customer email truncated in the PDF preview header

`numberOfLines={1}` at [InvoicePdfPreviewScreen.tsx:161](src/screens/pdf/InvoicePdfPreviewScreen.tsx#L161). The PDF itself prints it in full. **Sources:** QA-13 (A8-01, all templates).

### L-09 · LOW · The item form has no "All Units" option

The invoice line editor offers "All Units" (`showAllUnits` only at [InvoiceLineFormFields.tsx:708](src/components/invoice/InvoiceLineFormFields.tsx#L708)), but the Items form lists only its own family. **Decide** whether that's intended. **Sources:** QA-14.

### L-10 · LOW · Dashboard status counts include other-currency invoices

The USD view shows "$2,199.58 · 5 pending", but only 4 USD invoices are pending; the EUR invoice is counted. **Code:** [dashboard/calculations.ts:124-133](src/domain/dashboard/calculations.ts#L124-L133) counts every currency while the amounts are filtered by `inTotals`. **Fix:** gate the counts by `inTotals`. **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/FAIL_A9_03_dashboard_usd_5_pending_mixed_count.jpg`. **Sources:** CH-09.

### L-11 · LOW · The Edit Customer form doesn't match Create, and some fields are wrongly marked required

- "Billing Email Address *" is marked required on Edit ([EditCustomerScreen.tsx:304](src/screens/customer/EditCustomerScreen.tsx#L304)) but saves empty.
- The Custom "Logistics & Dimensions" fields show `*` but aren't required ([InvoiceLineFormFields.tsx:272](src/components/invoice/InvoiceLineFormFields.tsx#L272)). Screen readers announce both as "required".
- The address is one comma-joined "Street Address" on Edit, but four fields on Create.
- Edit has two back arrows, a "Save" link and a "Save Changes" button.
- The notes field is labelled "Invoice Notes & Terms" with the hint "Private notes about this customer".
- **Sources:** CH-11; Form Validation Audit M-1.

### L-12 · LOW · Customer notes are never shown on Customer Detail

Saved notes appear only in the Edit form. **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/UX_A4_05_notes_not_shown_on_detail.jpg`. **Sources:** CH-12.

### L-13 · LOW · Misleading, contradictory or jargon wording

- **Promises the app doesn't keep:**
  - Customer email hint: "Automated invoices, receipts & reminders will be sent here" ([CreateCustomerScreen.tsx:215](src/screens/customer/CreateCustomerScreen.tsx#L215), [EditCustomerScreen.tsx:316](src/screens/customer/EditCustomerScreen.tsx#L316)).
  - Items empty state: "…invoices and estimates" (there are no estimates).
  - QR screen: "Anyone can scan this code…" (see M-24).
  - Settings: "Backup & restore: Google Drive backup, automatic backup…" (on web, only file export exists).
  - "VCARD" badge on the Business hub.
  - "Download PDF" only opens the preview ([InvoiceDetailScreen.tsx:268](src/screens/invoice/InvoiceDetailScreen.tsx#L268)).
- **Developer jargon:**
  - "…now lives on its own screen."
  - "balance the accounts receivable ledger", "Ledger log".
  - "Business ID 216253".
  - "ID: ITEM_MX1".
  - "Step 1 of 1 · Direct Billing Profile".
  - "Syncs across all templates".
- **Wrong labels:**
  - Custom field "Tax — Specific tax category or exemption" (it's a %).
  - "Biometric Unlock (Face ID)" on Android ([SecurityScreen.tsx:111](src/screens/settings/SecurityScreen.tsx#L111)).
  - Weight preview row says "Quantity 10 kg".
  - Editing an issued invoice shows a "DRAFT" badge and "Save & Issue Invoice".
  - Dashboard "VAT QA-TAX-001" while the field is "Tax / VAT Number".
- **Sources:** CH-13; Form Validation Audit M-8; Feature Audit D9.

### L-14 · LOW · The Custom-type live preview hard-codes 120.00 next to "Tax: 20%"

With Qty 2 × 60.00 and 20% tax, the total should be 144.00 (or the label should say tax-exclusive). **Code:** [CustomInvoiceTypeScreen.tsx:177](src/screens/invoiceType/CustomInvoiceTypeScreen.tsx#L177). **Sources:** CH-14.

### L-15 · LOW · The Items catalog is hidden and can't be used from invoices

- Items is reachable only via Settings → Digital business card → Business → Items, and `SHOW_CATALOG_ADD_BUTTON = false` ([invoiceItemsVisibility.ts](src/screens/invoice/invoiceItemsVisibility.ts)), so the catalog isn't used by invoicing at all.
- Catalog items also *require* weight/length/width/height ([item/validation.ts:86-106](src/domain/item/validation.ts#L86-L106)).
- **Decide** whether to ship the catalog or remove it. **Fix M-22 first if it's enabled.**
- **Sources:** CH-15; O-4 (A6-03a N/A); Form Validation Audit H-7; Feature Audit ("Items and Payments buried").

### L-16 · LOW · Visual polish

- Avatar initials are inconsistent: "QL" on invoice detail vs "QA"/"QB" on lists.
- The "Create invoice" FAB covers a row's "Paid" badge.
- At desktop width, the "$" prefix sits below the input baseline once a value is typed. The Playwright run marked BUG-11 fixed at phone width; recheck.
- Template thumbnails are about 2,000 px tall and nearly empty at desktop width.
- The Plans "Unlimited" card is clipped with no scroll cue.
- In the line preview, the tax amount sits in the label column.
- The Weight icon is an anchor.
- **Evidence:** `QA_CHROME_FULL_EVIDENCE/screenshots/DISPLAY_A6_17_fab_covers_badge.jpg`, `UX_A3_06_template_thumb_empty.jpg`, `A10_06_plans_list.jpg`.
- **Sources:** CH-16; Chrome NOTES.

### L-17 · LOW · Customers with nothing billed are shown as "Settled"

The badge, the "Settled (4)" filter and "Settled ratio 100.0%" all count customers who have never been invoiced. Show "No invoices" instead and exclude them from the ratio. **Sources:** CH-17.

### L-18 · LOW · Settings navigation

- Tax, Payment terms, Currency and Invoice numbering all open the combined Invoice Settings screen at the top, not at the relevant section.
- The rows don't show the current value.
- Leaving Custom fields with unsaved toggles discards them with no prompt.
- **Sources:** CH-18.

### L-19 · LOW · Generic price validation messages; the item form doesn't scroll to the error

- Item form: `-5`, `1..5`, `abc` and `1,000` all say "Enter a valid price." The line editor says "can't be negative" for `-5`.
- No form hints that commas aren't allowed.
- The Item form doesn't scroll to the first error, so Save appears to do nothing.
- **Sources:** CH-19.

### L-20 · LOW · The Invoices "Total Outstanding" card ignores status filters

It stays the same under the Partial and Paid filters, but follows the search. Make it consistent. Its currency mixing is part of C-01. **Sources:** CH-20.

### L-21 · LOW · The Log Pay picker lists fully paid invoices

Selecting one shows a clear "fully paid" screen, but Back from there skips the picker and goes to the Dashboard. The "Pay in Full" chip also looks selected at $0.00. **Sources:** CH-21.

### L-22 · LOW · The Plans screen says "Not verified" while online, and shows a raw developer line

- "Current plan: Not verified — Connect to the internet…" shows while online, next to "CURRENT PLAN" on the Free card.
- A raw "[Development] RevenueCat is not supported on platform 'web'." line is visible.
- **Sources:** CH-22; Auth/RevenueCat audit ("plan shows Free while checking").

### L-23 · LOW · Support and account-deletion email is a personal Gmail; it must be set for release

- Help & Support and Delete Account show a personal Gmail address.
- If `METRIQO_SUPPORT_EMAIL` isn't set in EAS, Delete Account can't send a request at all.
- **Fix:** use a business address and set it in the EAS `production` environment.
- **Sources:** CH-23; Account Isolation report.

### L-24 · LOW · Theme "Could not save" error is swallowed

Seen once ("Your theme choice could not be saved."). The cause is discarded in [ThemePreferencePicker.tsx:25](src/components/settings/ThemePreferencePicker.tsx#L25). Log the error. **Sources:** O-2.

### L-25 · LOW · The Items list doesn't show the unit for measured items

For example, "Weight · $2.25" with no "per lb", or an Area item shown as "$10.00" with no m². The unit is saved correctly. **Sources:** O-3; CH A5.

### L-26 · LOW · Functions are passed as navigation params (non-serializable state)

- Console warning, 127 times: `params.onSelectCustomer`, `onSelectInvoice`, `onSaved`, `onCreated`.
- Harmless today (no state persistence or deep links), but it breaks state restore, deep links and web refresh in picker flows.
- Also one "Passing an object as the argument to 'navigate' is deprecated" warning.
- **Code:** [DashboardScreen.tsx:95,104](src/screens/dashboard/DashboardScreen.tsx#L95), [InvoiceListScreen.tsx:170](src/screens/invoice/InvoiceListScreen.tsx#L170), [CustomerDetailScreen.tsx:162](src/screens/customer/CustomerDetailScreen.tsx#L162), [useRequireBusinessProfile.ts:45](src/components/business/useRequireBusinessProfile.ts#L45), [tabs.ts:105](src/navigation/tabs.ts#L105).
- **Fix:** return the selection via route params or a small store instead of callbacks.
- **Sources:** Playwright console logs (`qa/evidence/console/*.log`).

### L-27 · LOW · Backup restore accepts values the forms would reject

Negative or zero amounts and prices, and percentages with no upper limit. **Code:** [backup/validation.ts:89,157-159,172](src/domain/backup/validation.ts#L89). **Fix:** reuse the form limits in the restore schema. **Sources:** Form Validation Audit M-5.

### L-28 · LOW · The "at least one line" rule is enforced only on screen

`invoiceStore.create` and `update` accept `items: []` ([invoiceStore.ts:63-70](src/state/invoiceStore.ts#L63-L70)). Assert it in the store too. **Sources:** Form Validation Audit M-10.

### L-29 · LOW · Loose input rules

- No maximum length on address, tax ID, notes and similar fields (`optionalTrimmed` in [business/validation.ts:11](src/domain/business/validation.ts#L11), [customer/validation.ts:5](src/domain/customer/validation.ts#L5)).
- Phone numbers accept and store letters ([businessCard/validation.ts:6-16](src/domain/businessCard/validation.ts#L6-L16)).
- Percentages take unlimited decimals, and a 100% discount is applied silently ([invoice/validation.ts:94-97](src/domain/invoice/validation.ts#L94-L97)).
- **Sources:** Form Validation Audit M-2, M-3, M-6.

### L-30 · LOW · The custom-unit popup has no error handling or length limit

`addUnit` has no try/catch and no length limit, and allows a unit from another family ([UnitOptionPicker.tsx:103](src/components/shared/UnitOptionPicker.tsx#L103)). **Sources:** Form Validation Audit M-9 (the duplicate case was fixed by BUG-08).

### L-31 · LOW · Zero-decimal currencies (JPY etc.) show ".00"

**Code:** [currency.ts:50-51](src/domain/business/currency.ts#L50-L51). **Fix:** use the ISO 4217 minor units, e.g. `Intl.NumberFormat` `maximumFractionDigits`. **Sources:** Device Test Plan open item 4.

### L-32 · LOW · UK-only tax presets and a silent USD default currency

Item tax presets are fixed to Standard 20%, Reduced 5%, Zero and Exempt ([ItemFormFields.tsx:40-45](src/components/item/ItemFormFields.tsx#L40-L45)). The currency silently defaults to USD ([combinedForm.ts:38](src/domain/business/combinedForm.ts#L38)). **Sources:** Form Validation Audit M-7.

### L-33 · LOW (accessibility) · Dark-mode primary buttons have about 3.2:1 contrast

White on `#5B8DF6` ([theme/colors.ts:69-71](src/theme/colors.ts#L69-L71)) is below the WCAG AA 4.5:1 level for normal text. The automated 3:1 check passed, which is why it wasn't flagged. **Sources:** Fix Report PDF, "OPEN decisions".

### L-34 · LOW · `.env.example` is missing variables

`EXPO_PUBLIC_UNLIMITED_MONTHLY_PRODUCT_ID` (read at [plans.ts:129](src/domain/subscription/plans.ts#L129)) and `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID` (H-06) are missing. Release Test Flow step 0.3 uses this file as its EAS checklist. **Sources:** root-audit re-check.

### L-35 · LOW (by design) · If the owner loses their Google account, that phone's data stays read-only permanently

The only way out is "Clear storage", which wipes everything. Document a support path, or allow "unlock with backup export". **Sources:** Account Isolation report §1 "Limits".

### L-36 · LOW · Business-rule and design risks to decide on

- Free-plan limits are enforced and counted per device, not per account. A reinstall or a second device resets them.
- Backups are plain JSON (disclose this in the privacy policy, H-05).
- Automatic Drive backup isn't tied to a plan.
- Local backups are never pruned.
- **Sources:** Supabase Auth Architecture Q7; Implementation Status; Auto Backup Implementation §6.

### L-37 · LOW · Release and repo hygiene

- Three keystores sit in the project root (`@mubashiraziz39__metriqo-invoice.jks`, `_OLD_1`, `_OLD_2`). They're git-ignored and untracked; move them out of the working folder and back them up securely.
- The `app.json` 1.0.8 bump is uncommitted (HEAD has 1.0.6). Commit it before the EAS build. `METRIQO_FINAL_RELEASE_TEST_FLOW.md` still says v1.0.5.
- The `qa:*` scripts in `package.json` point to `qa/`, which is excluded through `.git/info/exclude`, so they fail on a fresh clone or in CI.
- `QA_INVOICE_TEST_EVIDENCE/SUMMARY/FINAL_MOBILE_RELEASE_AUDIT.md` is still tracked although its folder is now ignored.
- Jest prints "a worker process has failed to exit gracefully", which means a leaked open handle in some test.
- **Sources:** root-audit re-check; Final Mobile Release Audit §5.

### L-38 · LOW · QA tooling gaps and minor UX notes

- **Vacuous test:** Playwright A12-06 "No stuck navigation" passed with "Checked 0 rows". The selector found nothing, so Settings navigation wasn't actually tested. Fix the test.
- Record Payment for a customer with no invoices says "No invoices yet" with no "Create invoice" button.
- The line preview says "No tax" while the Tax field is 5 and the price is 0.
- The Customers sort toggle cycles "A-Z" → "Balance", and the order looks reversed when every balance is $0 (recheck).
- **Sources:** `qa/evidence/REPORT.md` (A12-06 row); Chrome NOTES.

---

## Appendix A: Previously reported and now verified FIXED (don't re-open)

| Old ID | Issue | Verified by |
|---|---|---|
| BUG-02 | False "line total too large" error on invalid input | C24-BUG02 PASS (the remaining preview wording is L-01) |
| BUG-03, D-02, D-03 | Rounded quantities and prices on screen and PDF (86.63 ft²) | C24-BUG03/03b PASS; full precision printed |
| BUG-06, F-04, F-05 | "2.5 lb" vs "2.50 lb"; "60000 cm³" | C24-BUG06 PASS |
| BUG-07 | Total Item Price line unlabelled on PDF | C24-BUG07 PASS |
| BUG-08 | Duplicate custom unit casing, no feedback | C24-BUG08, A3-08, A5-02 PASS |
| BUG-09 | In-app preview table clipped with no cue | C24-BUG09 PASS (420 and 360 px) |
| BUG-10, F-06 | "VAT" vs "Tax" in the line preview | C24-BUG10 PASS |
| BUG-11, F-07 | "$" misaligned in the price input (web) | C24-BUG11 PASS at phone width (desktop recheck: L-16) |
| BUG-13, F-09 | Save errors swallowed without logging | Logged as `[InvoiceSave] failed at …` (the number-burn part is M-01) |
| — | One-cent rounding error (~0.3% of lines) | `fed5173`; 142,000-case fuzz; C01–C23 PASS |
| — | Double tap created two invoices | `d4c7511` |
| — | Dashboard summed currencies | `acc38c4`; C22, A9-03 PASS |
| D1, D5 | 24-hour verification lock; Free users blocked from recording payments | Code removed |
| D2 | UTC "today" | `todayLocalIso` used throughout |
| D3 (invoice link) | `metriqo://invoice` share link | Removed (the card link remains: M-24) |
| D4 | Default tax ignored on new lines | A3-02 PASS |
| D6 | Stale tests, `outcomeMessages.test.ts` syntax error | tsc clean; Jest 334 suites / 2,222 tests pass |
| D8 | Old invoices changed after business edits | Business and customer snapshots frozen at creation |
| D9 (logout) | Fake Log out | Real Google sign-out |
| D11 | Free limit 5 vs 8 | `plans.ts:60` = 8 |
| INV-24, INV-25 | Due date on invoice/PDF; Overdue status | C24-INV24, A7-04 PASS |
| Form H-6 | Hard-coded support email | Now `METRIQO_SUPPORT_EMAIL` via `app.config.js` |
| UUID H2 | Invoice number format undecided | `INV-01` format (`f997018`); A3-04 PASS |
| Backup D6 | Pruning other devices' backups | Limited to this install (`retention.ts`) |
| Google Sign-In #5, #9 | No account deletion; client-only read-only gate | `DeleteAccountModal`; `businessWriteGuards.ts` wraps every repository |

## Appendix B: Original ID → consolidated ID

| Original | → | Original | → | Original | → |
|---|---|---|---|---|---|
| QA-01 | H-01 | CH-01 | C-01 | BUG-01 | M-21 |
| QA-02 | H-02 | CH-02 | H-03 | BUG-04 | M-18 |
| QA-03 | M-01 | CH-03 | M-03 | BUG-05 | H-03 |
| QA-04 | M-18 | CH-04 | M-04 | BUG-12 | L-06 |
| QA-05 | M-19 | CH-05 | M-05 | O-1 | M-21 |
| QA-06 | L-01 | CH-06 | M-06 | O-2 | L-24 |
| QA-07 | L-02 | CH-07 | M-07 | O-3 | L-25 |
| QA-08 | L-03 | CH-08 | M-16 | O-4 | L-15 |
| QA-09 | L-04 | CH-09 | L-10 | O-5 | — (dev server only; no bug) |
| QA-10 | L-05 | CH-10 | M-20 | O-6 | — (Metro gzip slowness; environment) |
| QA-11 | L-06 | CH-11 | L-11 | Form C-1 | M-02 |
| QA-12 | L-07 | CH-12 | L-12 | Form C-2 | M-08 |
| QA-13 | L-08 | CH-13 | L-13 | Form H-2 | M-09 |
| QA-14 | L-09 | CH-14 | L-14 | Form H-3 / H-4 / H-5 | M-14 / M-11 / M-15 |
| — | — | CH-15 | L-15 | Form M-4 | M-16, M-17 |
| — | — | CH-16 | L-16 | Feature D7 / D10 | M-23 / C-01 |
| — | — | CH-17…CH-22 | L-17…L-22 | Device plan items 1 / 2 / 3 / 4 / 6 | M-13 / C-01 / M-09 / L-31 / M-12 |
| — | — | CH-23 | L-23 | Fix Report BUG-13 / BUG-14 | M-01 / L-04 |

## Appendix C: Suggested fix order

1. **C-01 + M-13 + L-10:** currency-safe aggregates in one pass (`activity.ts`, the list screens, payment screens, dashboard counts).
2. **H-01:** load stores in `EditBusinessScreen` (small, prevents silent data loss).
3. **M-01 + M-02:** invoice-number integrity (reserve inside the insert transaction; never write the counter from forms).
4. **M-08, M-12, M-15, M-10, M-14:** money and status correctness guards.
5. **H-05, H-06, L-23, L-34, L-37:** release configuration and compliance.
6. **H-04:** device run of the release test flow (and M-21 / M-11 observation).
7. If web ships: **H-02, H-03, M-18, M-19, L-04, L-05, L-06**.
8. The remaining MEDIUM items, then the LOW items by area (customers, items, settings, wording).

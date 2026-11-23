# Metriqo — Form, Input & Validation Audit

**Type:** Audit only. No code, database, UI, navigation or business logic was changed.
**Date:** 2026-11-22
**Branch inspected:** `dev`. This includes the uncommitted working-tree changes present at audit time, such as `UnitOptionPicker.tsx`, `customUnits.ts`, `InvoiceLineFormFields.tsx` and `CreateInvoiceItemsScreen.tsx`.
**Method:** Static reading of every screen, shared form component, Zod schema, form-mapping function, store and repository that takes user input. Small helper functions (URL and phone validators) were run in Node with sample inputs to confirm their behaviour. Nothing was run on a device.

### How to read this report

- **Current Status:** what the code enforces today. `Required` means the schema rejects an empty value. `Optional` means it accepts one. `Required*` means the label shows `*` but the schema does **not** enforce it.
- **Recommended:** `Required`, `Optional`, or `Conditional` (required only in a stated situation).
- **Severity tags:** 🔴 Critical · 🟠 High · 🟡 Medium · ⚪ Low.
- **Verified** means confirmed by reading code, and where useful by running the helper. **Unverified** means it depends on runtime, device or OS behaviour that static reading cannot prove. Those items are marked explicitly.
- Validation messages in the "Recommended" text are suggested wording, kept short for users aged 70+.

---

## 0. Executive summary: the decisions you need to make

| # | Decision | My recommendation |
|---|---|---|
| D1 | Must a business profile exist before invoicing? | **Keep as is.** Only **Business Name** is required (already enforced by `useRequireBusinessProfile`). Do not make address, phone, email or tax ID globally required. |
| D2 | Customer: which fields are required? | **Name only** (current). Keep email and phone optional. **Remove the misleading `*` on Edit Customer → "Billing Email Address \*"**. |
| D3 | Item catalog: should measurements (weight / length / width / height) be required? | **Change to Optional.** They are defaults that pre-fill each invoice line. The line itself is where they must be required (and already are). |
| D4 | Item / line price of **0**: allow? | **Allow 0, but do not pre-fill "0".** Start the field blank so the user must type a price. Optionally show a soft warning "This line is free (0.00). Continue?" |
| D5 | Due date: required? | **Optional** (current). Make it **conditional** with "Terms": if terms say "Net 30", the due date should follow. |
| D6 | Payment date in the future: allow? | **Block.** Today the schema and the picker both allow it (see H-3). |
| D7 | Country-specific tax data (buyer VAT number, GSTIN, HSN code, place of supply, and so on) | **Do not add as global requirements.** Treat it as a future "Tax region" option (see §14). |

**Top 5 risks found (details in §15):**

1. 🔴 **C-1 — Saving Invoice Settings can rewind the invoice number counter.** This causes duplicate-number collisions, and new invoices then fail to save.
2. 🔴 **C-2 — New invoice lines and new items start with price `0` already filled in**, which passes validation. A user can create a 0.00 invoice without noticing.
3. 🟠 **H-1 — The Instagram field's own placeholder (`@username`) fails its validation.**
4. 🟠 **H-2 — Decimal comma (`12,50`) is rejected everywhere.** Many European and Latin American phone keyboards type a comma on the decimal pad.
5. 🟠 **H-4 — App Lock can be turned on without checking that the device has a passcode or biometrics.** This risks a lockout. Unverified on a device.

---

## 1. Shared validation building blocks (used by many forms)

These rules apply wherever they are referenced below.

| Rule | Where | Behaviour (verified) | Issue |
|---|---|---|---|
| `optionalTrimmed()` | each `domain/*/validation.ts` | Trims; blank → `null` | No max length anywhere it is used (address, tax ID, notes, terms, SKU, description, reference…). SQLite `TEXT` has no limit, so very long pastes are stored and printed on PDFs. |
| `isValidPhone` | [businessCard/validation.ts:13-16](src/domain/businessCard/validation.ts#L13-L16) | Strips **every** non-digit, then requires 7–15 digits (optional leading `+`) | 🟡 Letters are accepted: `abc1234567` passes and is **stored as typed**. Extensions (`ext 22`) are rejected. |
| `isValidUrl` + `normalizeUrl` | [businessCard/validation.ts:19-35](src/domain/businessCard/validation.ts#L19-L35) | Adds `https://` if missing; needs a `.` in the host | `@username` fails (see H-1). `a.b` passes. That is acceptable. |
| Email | `z.string().email()` | Standard Zod email | Not lower-cased; Customer → shared `CustomerFormFields` lacks `autoCapitalize="none"` (component is unused, see §5). |
| `currencyCodeField` | [currencies.ts:284-289](src/domain/business/currencies.ts#L284-L289) | Picker over ISO 4217 list; upper-cased | ✅ Good. |
| Decimal pattern | `/^\d+(\.\d+)?$/` in all numeric schemas | Dot only; no sign; no thousands separator | 🟠 **H-2**: `12,50` and `1,000` are rejected. The message is just "Enter a valid price." |
| Numeric limits | [numericLimits.ts](src/domain/shared/numericLimits.ts) | Money ≤ 9,999,999,999.99 (2 dp), Price 4 dp, Measure ≤ 99,999,999 (6 dp) | ✅ Strong. **Percent fields (tax/discount) have no decimal-place limit**, e.g. `7.123456789` is accepted. |
| Percent | `optionalPercentField` | 0–100 | Accepts unlimited decimals. A 100 % discount is allowed and silently gives a 0.00 line. |
| Dates | `isValidCalendarDate` | `YYYY-MM-DD`, real calendar date | No sensible year range, e.g. 1900 or 2999 is accepted. The UI uses a picker, so this risk is low. |
| `FormField` | [FormField.tsx](src/components/businessCard/FormField.tsx) | Reads "X, required" to screen readers when the label ends in `*` | Because of this, a `*` on an optional field also **misleads screen-reader users** (see M-1). |

---

## 2. Business Profile: Edit Business (combined Business and Digital Card form)

**Files:** [EditBusinessScreen.tsx](src/screens/business/EditBusinessScreen.tsx), schema [combinedForm.ts:18-21](src/domain/business/combinedForm.ts#L18-L21) → [businessCard/validation.ts:62-83](src/domain/businessCard/validation.ts#L62-L83) + [business/validation.ts:39-48](src/domain/business/validation.ts#L39-L48). Reached from Business, Digital Card and the "require business before first invoice" flow ([useRequireBusinessProfile.ts](src/components/business/useRequireBusinessProfile.ts)).

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Logo (image picker) | Optional | **Optional** | Copied to durable storage on save | File size and type are checked only by backup (`MAX_LOGO_BYTES`), not at pick time | Nice to have; many sole traders have no logo. |
| Business Name (text) | **Required** | **Required** | trim, 1–120 chars. Msg: "Business name is required." | — | Legally needed on every invoice worldwide. Already the only gate for invoicing ([validation.ts:101-103](src/domain/business/validation.ts#L101-L103)). |
| Owner / Contact Name (text) | Optional | **Optional** | trim | Max length (suggest 120) | Not legally needed for invoices. |
| Phone (phone-pad) | Optional | **Optional** | 7–15 digits after stripping. Msg: "Enter a valid phone number (7–15 digits)." | Reject letters; optionally store normalised | Contact is useful but not mandatory. Suggested msg: "Use digits only, e.g. +44 7700 900123." |
| Email Address (email) | Optional | **Optional** (recommend strongly via hint) | Zod email | Lower-case on save; max 254 | Optional because many small traders work by phone. |
| Website (url) | Optional | **Optional** | normalise + URL check. Msg: "Enter a valid website URL." | — | Fine. |
| Business Address (multiline) | Optional | **Optional globally** · *Country-specific required* | trim | Max length (suggest 300) | Required for VAT/GST invoices in EU, UK, India, AU and others, but not for every small trader. See §14. |
| Base Currency (picker) | Required (picker, default `USD`) | **Required** (keep picker) | ISO list. Msg: "Choose a currency from the list." | — | 🟡 Default `USD` is silently assumed for non-US users ([combinedForm.ts:38](src/domain/business/combinedForm.ts#L38)). Recommend asking once on first setup instead of defaulting. |
| Tax / VAT Number (text) | Optional | **Optional globally** · *Conditional* (required only if the user charges tax, in VAT/GST countries) | trim | Max length (suggest 30); allow letters, digits, spaces, `-`; no per-country format check unless a tax region is chosen | See §14. Do not enforce globally. |
| Invoice Prefix (text) | Optional (blank → `INV-`) | **Optional** | trim, max 12. Msg: "Keep the prefix short (max 12 characters)." | Allowed characters (suggest letters, digits, `-` `/` `_`); backup allows 50 ([backup/validation.ts:63](src/domain/backup/validation.ts#L63)) | Blank silently becomes `INV-`. That is fine but should be visible. |
| Next invoice number (read-only display) | Read-only display **but still saved** | **Must never be written by this form** | `int ≥ 1` | — | 🔴 See **C-1**. The form keeps a hidden `nextInvoiceNumber` value ([combinedForm.ts:41](src/domain/business/combinedForm.ts#L41)) and writes it back ([SqliteBusinessRepository.ts:177](src/data/business/SqliteBusinessRepository.ts#L177)). |
| WhatsApp Business (phone-pad) | Optional | **Optional** | Same as phone | Reject letters | Placeholder `+44 ...` is UK-centric. |
| Facebook Page (text) | Optional | **Optional** | URL check | — | Placeholder `facebook.com/page` passes ✅. |
| Instagram Handle (text) | Optional | **Optional** | **URL check** | 🟠 **H-1**: placeholder `@username` ([EditBusinessScreen.tsx:231](src/screens/business/EditBusinessScreen.tsx#L231)) **fails** this check (verified: `isValidUrl('@username') === false`). | Accept `@handle` and convert it to `https://instagram.com/handle`, or change the label/placeholder to a URL. |
| Google Maps Location (text) | Optional | **Optional** | URL check | — | Placeholder `maps.google.com/...` passes ✅. |

**Error and placeholder notes:** Only the social fields have placeholders. Save failure shows the toast "Couldn't save – Your changes could not be saved. Please try again."

---

## 3. Invoice Settings, Invoice Templates, Pricing Method

### 3a. Invoice Settings: [InvoiceSettingsScreen.tsx](src/screens/business/InvoiceSettingsScreen.tsx), schema [business/validation.ts:73-91](src/domain/business/validation.ts#L73-L91)

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Prefix (text) | Optional (→ `INV-`) | **Optional** | max 12 | Allowed characters | Same as §2. |
| Next Sequence (read-only) | Read-only **but saved from stale state** | **Never written by this form** | `int ≥ 1` | — | 🔴 **C-1**. The screen does **not** reload settings on open ([InvoiceSettingsScreen.tsx:59](src/screens/business/InvoiceSettingsScreen.tsx#L59)). It uses whatever the persistent Settings tab loaded earlier ([SettingsScreen.tsx:66-69](src/screens/settings/SettingsScreen.tsx#L66-L69)). |
| Currency (picker) | Required | **Required** | ISO list | Warn: "Changing currency affects new invoices only." | Existing invoices keep their snapshot currency (verified in `invoiceStore.create`), but the user isn't told. |
| Pricing Method (chips) | Required (default `general`) | **Required** (default OK) | enum | — | — |
| Default tax rate % (decimal) | Optional | **Optional** | 0–100. Msg: "Enter a tax rate between 0 and 100." | Max 2–3 decimal places | Applied to new lines ([snapshot.ts:68,82](src/domain/invoice/snapshot.ts#L68)). |
| Default Due Date Rules (chips) | Optional (`No default`) | **Optional** | enum list (0/7/15/30/45/60) | — | ✅ |
| Invoice Template (radio) | Required (default `classic`) | **Required** (default OK) | enum | — | ✅ |

### 3b. Invoice Templates screen: [InvoiceTemplatesScreen.tsx](src/screens/settings/InvoiceTemplatesScreen.tsx)
One radio choice. It reloads settings on mount ([line 38-40](src/screens/settings/InvoiceTemplatesScreen.tsx#L38-L40)), but `settingsWithTemplate()` also writes `nextInvoiceNumber` back ([formMapping.ts:88](src/domain/business/formMapping.ts#L88)). This has the same root cause as C-1, with a much smaller window, so it is ⚪ Low.

### 3c. Invoice Type Selection and Custom Invoice Type builder
[InvoiceTypeSelectionScreen.tsx](src/screens/invoiceType/InvoiceTypeSelectionScreen.tsx), [CustomInvoiceTypeScreen.tsx](src/screens/invoiceType/CustomInvoiceTypeScreen.tsx)

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Pricing method (single choice) | Required | **Required** | enum | — | ✅ |
| Custom field toggles (multi-select) | "Always included" fields locked on | **Keep** | `normalizeCustomFieldKeys` | Warn when no price-driving field is chosen (e.g. no Quantity: every line = 1 × price). Unverified whether a hint exists. | Prevents a confusing custom type. |

---

## 4. Customer: Create Customer

**File:** [CreateCustomerScreen.tsx](src/screens/customer/CreateCustomerScreen.tsx). Schema: [customer/validation.ts:32-42](src/domain/customer/validation.ts#L32-L42).

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Full Name or Business Name (text) | **Required** | **Required** | trim, 1–160. Msg: "Customer name is required." | Soft duplicate warning ("A customer with this name already exists. Save anyway?") | Every invoice needs a buyer name. |
| Phone Number (phone-pad) | Optional | **Optional** | 7–15 digits | Reject letters | — |
| Billing Email (email) | Optional | **Optional** | Zod email | Lower-case; max 254 | 🟡 Helper text "Automated invoices, receipts & reminders will be sent here" ([line 215](src/screens/customer/CreateCustomerScreen.tsx#L215)) is misleading. I found no automated sending in the codebase (offline app, manual share). Unverified for future features. |
| Street and Number (text) | Optional, **no validation** | **Optional** | none (local state, not in schema) | Max length | Combined into one `address` string on save. |
| City / Town (text) | Optional, no validation | **Optional** | none | Max length | — |
| Postcode / ZIP (text, caps) | Optional, no validation | **Optional** | none | Max length 12. No format check unless a tax region is set. | — |
| State / County (text) | Optional, no validation | **Optional** | none | Max length | — |
| Operational Instructions / Notes (multiline) | Optional | **Optional** | max 500 (counter shown) | — | ✅ |
| *Website* | In schema, **not shown** on this screen | **Optional** (OK to keep hidden) | URL check | — | Only reachable through data restore. |
| *Customer Tax / VAT ID* | **Does not exist** | **Conditional / country-specific** (§14) | — | — | Needed for EU/UK B2B reverse charge and for India GST B2B. Not needed globally. |

**Placeholders:** UK-style examples everywhere (`+44 7700 900123`, `EC2N 4AH`, `London`). ⚪ Consider locale-neutral examples.

## 5. Customer: Edit Customer

**File:** [EditCustomerScreen.tsx](src/screens/customer/EditCustomerScreen.tsx)

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Company / Full Name | **Required** | **Required** | 1–160 | Duplicate warning | — |
| Phone Number | Optional | **Optional** | 7–15 digits | Reject letters | — |
| Billing Email Address | **Required\*** (label has `*`, schema optional) | **Optional**: remove `*` | Zod email | — | 🟡 **M-1**: `*` at [line 304](src/screens/customer/EditCustomerScreen.tsx#L304) is false. Screen readers announce "required" too. Helper "Automated invoices & payment receipts deliver here" ([line 316](src/screens/customer/EditCustomerScreen.tsx#L316)) is misleading. |
| Street Address (single line) | Optional | **Optional** | trim | Max length | Create uses 4 fields; Edit uses 1 combined field. Inconsistent but harmless. |
| Special Invoicing Instructions (notes) | Optional | **Optional** | max 500 | — | Helper correctly says "Private notes". |

**Dead code:** [CustomerFormFields.tsx](src/components/customer/CustomerFormFields.tsx) is not imported anywhere (verified by grep). It is harmless, but it would drift if reused.

---

## 6. Item / Product: Create Item and Edit Item (shared `ItemFormFields`)

**Files:** [ItemFormFields.tsx](src/components/item/ItemFormFields.tsx), [CreateItemScreen.tsx](src/screens/item/CreateItemScreen.tsx), [EditItemScreen.tsx](src/screens/item/EditItemScreen.tsx). Schema [item/validation.ts:57-111](src/domain/item/validation.ts#L57-L111).

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Item Name (text) | **Required** | **Required** | 1–160. Msg: "Item name is required." | Soft duplicate warning | — |
| SKU / Barcode (text) | Optional | **Optional** | trim | Max length 64; not unique (documented) | — |
| Price mode toggle (Unit / Total) | Required (default `unit`) | **Required** (default OK) | enum | — | — |
| Price / Total Item Price (decimal) | **Required**, **pre-filled `0`** | **Required, start blank**; allow 0 with confirmation | `^\d+(\.\d+)?$`, ≤ 9,999,999,999.99, 4 dp. Msg: "Enter a valid price." | 🔴 **C-2**: default `"0"` ([item/formMapping.ts:13](src/domain/item/formMapping.ts#L13), [item/types.ts:69](src/domain/item/types.ts#L69)) means the "required" rule never fires. | Prevents 0.00 catalog items that later produce 0.00 invoice lines. Suggested msg: "Enter a price." |
| Billing Unit (dropdown) | Optional | **Optional** | free text + custom units | — | Shown for General/Quantity/Service only. |
| Tax / VAT preset chips | Optional | **Optional** | write into Tax rate | — | 🟡 Presets are **UK rates** (20 % / 5 % / 0 % / Exempt) ([lines 40-45](src/components/item/ItemFormFields.tsx#L40-L45)), shown to every country. "Exempt" stores `null`, identical to "no tax", so the PDF cannot print "Exempt". Country-specific (§14). |
| Tax rate % (decimal) | Optional | **Optional** | 0–100 | Max 2–3 dp | — |
| Pricing Method (dropdown, or locked) | Required | **Required** | enum; locked when created from an invoice | — | ✅ |
| Weight (decimal), Weight method | **Required** (> 0) | **Optional** (catalog default) | > 0, ≤ 99,999,999, 6 dp | — | 🟠 **D3**: the real quantity differs per job, and the invoice line already requires it ([invoice/validation.ts:203-204](src/domain/invoice/validation.ts#L203-L204)). Forcing it here makes users type fake numbers. |
| Weight unit (dropdown) | Auto-filled (`kg`) | **Optional** (auto-fill OK) | — | — | — |
| Length (decimal), Length/Area/Volume | **Required** (> 0) | **Optional** | > 0 | — | Same reason as Weight, e.g. "Tiling per m²" has no fixed length. |
| Width (decimal), Area/Volume | **Required** (> 0) | **Optional** | > 0 | — | Same. |
| Height (decimal), Volume | **Required** (> 0) | **Optional** | > 0 | — | Same. |
| Length unit (dropdown) | Auto-filled (`m`) | **Optional** | — | — | — |
| *Time unit* | **Not on the item form** | **Optional** | — | `relevantFields.ts` lists `timeUnit` ([line 23](src/domain/item/relevantFields.ts#L23)) but the form, schema and type have no such field | ⚪ Time items fall back to the method default (`hr`) on each line. |
| Item Description (multiline) | Optional | **Optional** | trim | Max length (suggest 1,000) | Printed on PDFs. |

---

## 7. Invoice: start of flow and Create Invoice Items

**Files:** [CreateInvoiceItemsScreen.tsx](src/screens/invoice/CreateInvoiceItemsScreen.tsx), [invoiceDraftStore.ts](src/state/invoiceDraftStore.ts)

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Business profile (gate) | **Required** (name only) | **Required** (name only) | `useRequireBusinessProfile` → opens Edit Business | — | ✅ Good balance. |
| Customer (picker) | **Required** | **Required** | Review save stops with "No customer is selected for this invoice." | — | ✅ |
| Pricing Method (switch) | Required | **Required** | Incompatible switch asks for confirmation | — | ✅ |
| Line items (list) | **≥ 1 required** (UI only) | **≥ 1 required**, also enforced in the store/repository | Toast "Add at least one item…" at [line 163-164](src/screens/invoice/CreateInvoiceItemsScreen.tsx#L163-L164) | `invoiceStore.create/update` do not reject `items: []` | 🟡 Defence in depth for offline integrity. |
| Lines added from catalog | Not re-validated | **Validate against the line schema on add** | `invoiceLineFromItem` copies item values ([snapshot.ts:34-70](src/domain/invoice/snapshot.ts#L34-L70)) | A 0-price item, or an item missing measurements (if D3 is adopted), goes straight in | 🟠 If D3 is adopted, a catalog line must open the line editor (or be flagged "Needs quantity") instead of being added silently. |

---

## 8. Invoice: Add / Edit Line Item (all pricing methods and measurement modes)

**Files:** [EditInvoiceLineScreen.tsx](src/screens/invoice/EditInvoiceLineScreen.tsx), [InvoiceLineFormFields.tsx](src/components/invoice/InvoiceLineFormFields.tsx). Schema [invoice/validation.ts:64-240](src/domain/invoice/validation.ts#L64-L240).

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Pricing Method | Editable only on the first line, else read-only | Keep | enum | — | ✅ |
| Item Name (text) | **Required** | **Required** | 1–160 | — | Legally needed (description of goods/services). |
| Description (multiline) | Optional (if field enabled) | **Optional** | trim | Max length | — |
| SKU (text) | Optional (if enabled) | **Optional** | trim | Max length | — |
| Measurement mode (Calculate / Enter Total) | Required (default `calculate`) | Keep | enum; inactive inputs dropped before validation | — | ✅ Well designed. |
| Quantity (stepper), General / Quantity / Service / Custom-with-Qty | **Required** when shown, > 0 | **Required** when shown | > 0, 6 dp. Msgs: "Quantity is required." / "Enter a quantity greater than 0." | ⚪ Stepper minus button can reach `0` ([line 560](src/components/invoice/InvoiceLineFormFields.tsx#L560)); validation then catches it. Consider minimum 1 for the stepper. | — |
| Duration (Time method, `quantity`) | **Required** > 0 | **Required** | "Enter a duration greater than 0." | — | ✅ |
| Weight (Weight method) | **Required** > 0 | **Required** | ✅ | — | ✅ |
| Length (Length; Area/Volume in Calculate mode) | **Required** > 0 | **Required** (conditional on mode) | ✅ | — | ✅ |
| Width (Area/Volume, Calculate) | **Required** > 0 | **Conditional** | ✅ | — | ✅ |
| Height (Volume, Calculate) | **Required** > 0 | **Conditional** | ✅ | — | ✅ |
| Total area / volume (Enter Total mode) | **Required** > 0 | **Conditional** | ≤ 999,999,999,999, 6 dp | — | ✅ |
| Unit / Weight unit / Length unit / Time unit (dropdowns) | Optional, auto-defaulted | **Required for measured methods** (auto-default is fine) | Wrong-family unit rejected: "Choose a weight unit." etc. | ⚪ A blank unit is possible on measured lines if the user picks an empty custom unit (unverified) | A weight without a unit is ambiguous on an invoice. |
| Logistics & Dimensions (Custom, descriptive extra weight/length/…) | **Required\*** (label `*`, not enforced) | **Optional**: remove `*` | Format/limit only | 🟡 **M-1**: label adds `*` ([line 271](src/components/invoice/InvoiceLineFormFields.tsx#L271)) but the schema does not require it | Misleading for users and screen readers. |
| Price mode (Unit / Total) | Required (default `unit`) | Keep | enum; inactive price zeroed | — | ✅ |
| Unit Price (decimal) | **Required**, **pre-filled `0`** for new manual lines | **Required, start blank** | ≤ 9,999,999,999.99, 4 dp | 🔴 **C-2**: `EMPTY_INVOICE_ITEM_INPUT.unitPrice = 0` ([types.ts:157](src/domain/invoice/types.ts#L157)) → form shows `"0"` ([formMapping.ts:33](src/domain/invoice/formMapping.ts#L33)), so "required" never fires | Suggested msg: "Enter a price." Allow `0` only when typed on purpose. |
| Total Item Price (decimal, Total mode) | **Required** (starts blank ✅) | **Required** | same limits | — | ✅ |
| Tax % (decimal) | Optional, pre-filled from item or business default | **Optional** | 0–100 | Max 2–3 dp | — |
| Discount % (decimal + chips 0/5/10) | Optional, pre-filled `0` | **Optional** | 0–100 | Max 2 dp; confirm on 100 % ("This line will be free.") | A 100 % discount silently gives 0.00. |
| *(calculated)* Line total | — | — | Calculated quantity ≤ 999,999,999,999 and line ≤ money limit | — | ✅ Strong (BUG-06 work). |

---

## 9. Invoice: Review / Details step (create, edit, duplicate)

**Files:** [InvoiceReviewScreen.tsx](src/screens/invoice/InvoiceReviewScreen.tsx), [InvoiceDetailsFormFields.tsx](src/components/invoice/InvoiceDetailsFormFields.tsx). Schema [invoice/validation.ts:327-337](src/domain/invoice/validation.ts#L327-L337).

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Invoice number | Auto, read-only | Keep (auto) | Atomic reservation + DB unique index ([schema.ts:241](src/data/db/schema.ts#L241)) | Protect the counter from form writes (C-1) | Sequential unique numbering is a legal requirement in most VAT regimes. |
| Invoice date (date picker) | **Required** (default today) | **Required** | Valid calendar date | Optional: warn if more than 1 year in the past or future | — |
| Due date (date picker) | Optional | **Optional**, **conditional** on Terms | ≥ invoice date. Msg: "Due date cannot be before the issue date." | 🟡 Picker `minimumDate = today` ([line 56](src/components/invoice/InvoiceDetailsFormFields.tsx#L56)) conflicts with the schema. When editing an older invoice, its own past due date can't be re-picked. No way to **clear** a due date once set (no clear control found in [DateField.tsx](src/components/shared/DateField.tsx), unverified on device). | Use invoice date as the minimum; add "Clear". |
| Notes (multiline) | Optional | **Optional** | trim | Max length (suggest 1,000) | Printed on PDF. |
| Terms (multiline) | Optional, pre-filled from default terms (e.g. "Net 30") | **Optional** | trim | Max length. Consistency with due date. | 🟡 **Duplicate** copies Terms but clears the due date ([invoiceDraftStore.ts:129-131](src/state/invoiceDraftStore.ts#L129-L131)), so the invoice says "Net 30" with no due date. Changing the invoice date does not move the due date. |
| Currency (hidden) | From business or source invoice | Keep | — | — | Duplicate keeps the old currency (documented). |

**Edit mode extra:** [invoiceStore.update](src/state/invoiceStore.ts#L200-L208) checks money limits only. An invoice that is already part- or fully-paid can be edited so its total drops **below the amount paid** (becomes "Overpaid") without a warning. 🟠 **H-5**.

---

## 10. Payments: Record Payment and Edit Payment

**Files:** [RecordPaymentScreen.tsx](src/screens/payment/RecordPaymentScreen.tsx), [EditPaymentScreen.tsx](src/screens/payment/EditPaymentScreen.tsx), [PaymentFormFields.tsx](src/components/payment/PaymentFormFields.tsx). Schema [payment/validation.ts](src/domain/payment/validation.ts).

| Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| Amount Received (decimal) | **Required**, starts blank ✅ | **Required** | > 0, 2 dp, ≤ money limit, ≤ remaining balance. Msgs: "Enter an amount greater than 0." / "Amount can't exceed the remaining balance (123.40)." | ⚪ Message shows no currency symbol | Correct design: blank start, live over-balance check. |
| Full / Half quick-fill buttons | — | Keep | Sets amount and date to today | — | ✅ |
| Payment Date (date picker) | **Required** (default today) | **Required**, not in the future | ≥ invoice date. Msg: "Payment date can't be before the invoice date (2026-09-11)." | 🟠 **H-3**: `maximumDate={null}` ([PaymentFormFields.tsx:112](src/components/payment/PaymentFormFields.tsx#L112)) and no schema check, so **future payment dates are accepted** | A future receipt distorts "paid" status and dashboards. Msg: "Payment date can't be in the future." Also show the date in display format, not ISO. |
| Method (icon grid) | Required (default **Cash**) | **Required**; default OK | enum | — | ⚪ The default "Cash" may be recorded without a conscious choice. Acceptable. |
| Reference / Transaction ID (text) | Optional | **Optional** | trim | Max length (suggest 100) | — |
| Internal Notes (multiline) | Optional | **Optional** | trim | Max length (suggest 500) | — |
| Cancelled invoice | Blocked ✅ | Keep | Screen shows "This invoice is cancelled" | — | ✅ |

---

## 11. Discounts and taxes (cross-cutting)

| Topic | Current | Recommendation |
|---|---|---|
| Where tax and discount live | **Per line only.** No invoice-level discount, shipping or rounding field exists (verified: `invoiceDetailsFormSchema` has dates/notes/terms only) | Keep simple. If an invoice-level discount is added later, validate 0 ≤ discount ≤ subtotal. |
| Order of calculation | Discount first, then tax on the discounted amount ([calculations.ts:113-118](src/domain/invoice/calculations.ts#L113-L118)) | ✅ Correct international convention. |
| Rounding | Rounded to cents per line, then summed | ✅ Fine. Note that some VAT regimes require rounding per invoice total, which is country-specific (§14). |
| Percent precision | Unlimited decimals | Limit to 2 dp (tax may need 3, e.g. 8.875 % NYC). |
| Tax label | Single "Tax" | Country-specific naming (VAT/GST/Sales tax) belongs to a future tax region setting. |

---

## 12. Custom units, Help, Security, Backup, Subscription and other inputs

| Screen / Field | Current Status | Recommended | Existing Validation | Missing Validation | Reason |
|---|---|---|---|---|---|
| **Add custom unit** modal: Unit name ([UnitOptionPicker.tsx:94-103](src/components/shared/UnitOptionPicker.tsx#L94-L103)) | **Required** | **Required** | Non-blank ("Enter a unit name."); case-insensitive duplicate check within the same family | Max length (suggest 15); block a built-in unit of **another** family (e.g. adding "hr" as a weight unit is saved, then rejected by `measurementUnitRule`); no `try/catch` around `addUnit`, so a failed save leaves the modal with no message. When "KG" duplicates "kg", the field is set to "KG", not the existing "kg". | 🟡 |
| **Help & Feedback**: category (radio) | Required (default "Report a Problem") | Keep | — | — | ✅ |
| **Help & Feedback**: message | **Required** | **Required** | 10–2,000 chars. Msgs: "Please write your message first." / "Please write a little more so we can help." | — | ✅ Excellent wording for older users. |
| **Help & Feedback**: support email (config) | — | — | `getSupportEmail(process.env.EXPO_PUBLIC_SUPPORT_EMAIL)` ([feedback.ts:77](src/domain/feedback/feedback.ts#L77)) | 🟠 **H-6**: the code comment and `.env.example` both say the variable **must** use the `EXPO_PUBLIC_` prefix to reach the app, but the variable is named `EXPO_PUBLIC_SUPPORT_EMAIL`. If that is correct, the Send button stays disabled in real builds. **Unverified**: confirm with a production build. | Blocks the only support channel. |
| **Help & Support** popup ([HelpSupportModal.tsx](src/components/help/HelpSupportModal.tsx)) | No inputs (links only) | — | — | Same env var as above | — |
| **Security**: App Lock toggle | Optional | **Optional**, conditional on device security | none | 🟠 **H-4**: enabling does not check that a device passcode or biometrics exists, and does not run a test authentication first ([SecurityScreen.tsx:102-109](src/screens/settings/SecurityScreen.tsx#L102-L109)). Unlock calls `authenticateAsync` ([appLockStore.ts:51-54](src/state/appLockStore.ts#L51-L54)). On a device with no passcode this may always fail, which means lockout. **Unverified on device.** | Require one successful authentication before saving "on". |
| **Security**: Biometric Unlock toggle | Optional, disabled if unsupported | Keep | `hasHardware && isEnrolled` | — | ✅ |
| **Backup (Google Drive)**: Automatic backup toggle | Optional, disabled until signed in | Keep | — | — | ✅ |
| **Backup**: Restore (file / Drive) | Confirmation dialog + full schema validation ([backup/validation.ts](src/domain/backup/validation.ts)) | Keep, tighten | Types, enums, ISO dates, checksum, size limits | 🟡 **M-5**: restore accepts values the forms reject: negative or zero `payment.amount` ([line 172](src/domain/backup/validation.ts#L172)), negative `unitPrice` ([157](src/domain/backup/validation.ts#L157)) / `defaultPrice` ([89](src/domain/backup/validation.ts#L89)), unbounded `discountPercent`/`taxPercent` on lines ([158](src/domain/backup/validation.ts#L158)), prefix up to 50, any 1–10-char currency. A hand-edited or corrupted file can import impossible data. | Reuse the form limits in the restore schema. |
| **Cloud Backup**: Enable toggle | Optional | Keep | — | — | Placeholder feature ("Upgrading isn't available yet"). |
| **Theme preference** picker | Required (default system) | Keep | enum | — | ✅ |
| **Pricing / Account / Upgrade Storage / Refer & Earn** | No text inputs (plan buttons only) | — | Store-side purchase flow | — | Nothing to validate in-app. |
| **Digital Card / QR / Share Card** | No inputs (edits go to Edit Business) | — | — | — | Covered by §2. |
| **Invoice PDF preview / Invoice limit modal / Onboarding tour** | No inputs | — | — | — | — |
| **Search bars** (Customers ×2, Invoices, Items, Payments) | Optional free text | Optional | none needed | ⚪ Item search placeholder mentions "category" ([ItemListScreen.tsx:167](src/screens/item/ItemListScreen.tsx#L167)) but items have no category field | Copy fix only. |

---

## 13. Invalid or risky default values

| Default | Where | Risk | Recommendation |
|---|---|---|---|
| Unit price `0` on new manual lines | [types.ts:157](src/domain/invoice/types.ts#L157) → [formMapping.ts:33](src/domain/invoice/formMapping.ts#L33) | 🔴 0.00 lines pass "required" | Start blank. |
| Item default price `0` | [item/types.ts:69](src/domain/item/types.ts#L69) → [item/formMapping.ts:13](src/domain/item/formMapping.ts#L13) | 🔴 0.00 catalog items | Start blank. |
| Currency `USD` | [business/types.ts](src/domain/business/types.ts), [combinedForm.ts:38](src/domain/business/combinedForm.ts#L38) | 🟡 Non-US user invoices in USD without noticing | Ask during first business setup, or pre-select from device locale with a visible confirmation. |
| Tax presets 20 % / 5 % | [ItemFormFields.tsx:40-45](src/components/item/ItemFormFields.tsx#L40-L45) | 🟡 UK rates for everyone | Show presets only for a chosen tax region, or show just "No tax" + custom. |
| Discount `0` | [snapshot.ts:66,81](src/domain/invoice/snapshot.ts#L66) | None | Fine. |
| Payment method `cash` | [payment/formMapping.ts:21](src/domain/payment/formMapping.ts#L21) | ⚪ | Fine. |
| Hidden `nextInvoiceNumber` form value | [combinedForm.ts:41](src/domain/business/combinedForm.ts#L41), [formMapping.ts:49,88](src/domain/business/formMapping.ts#L49) | 🔴 C-1 | Remove it from what these forms write. |
| Prefix blank → `INV-` | [validation.ts:43](src/domain/business/validation.ts#L43) | ⚪ | Fine; show the preview (already shown). |
| Terms copied on duplicate, due date cleared | [invoiceDraftStore.ts:129-131](src/state/invoiceDraftStore.ts#L129-L131) | 🟡 | Recompute due date from terms, or clear both. |

---

## 14. Country-specific legal and tax requirements (flag only: do NOT make global)

These are **not** recommended as mandatory for all users. They are listed so you can decide later whether to add an optional "Tax region" setting that switches them on.

| Region (examples) | Typically required on a tax invoice | Metriqo today |
|---|---|---|
| EU (VAT Directive art. 226) | Seller name and address, seller VAT number, **buyer VAT number for B2B reverse charge**, sequential number, issue date, **supply date** (if different), VAT rate and amount per rate, exemption reason text | Seller VAT number field ✅ (optional). No buyer VAT number, no supply date, no exemption reason. |
| UK (HMRC) | Similar to EU; simplified invoice allowed under £250 | Same as above. |
| India (GST) | Seller **and** buyer GSTIN, HSN/SAC code per line, place of supply, CGST/SGST/IGST split | None of the GST-specific fields. |
| Saudi Arabia (ZATCA) | e-invoicing XML + QR, VAT number | Not supported. Out of scope for an offline app. |
| Australia (GST) | ABN, "Tax invoice" wording ≥ AUD 82.50 | Tax ID ✅ (generic label). |
| USA | No federal invoice-content law; sales tax by state | Current model is sufficient. |
| Pakistan (FBR) | NTN/STRN for registered sellers | Tax ID ✅ (generic). |

**Recommendation:** keep the current global minimum (business name, customer name, item name, quantity/measure, price, invoice number, invoice date). Add a conditional rule in future: *"If the business has a Tax / VAT number **and** any line has tax > 0, then business address becomes required."* This matches most VAT regimes without burdening non-registered traders. **Not implemented; for your approval.**

---

## 15. Critical financial and data-integrity risks (prioritised)

### 🔴 Critical

**C-1: Invoice Settings (and the Business form) can roll the invoice counter backwards.** Verified by code reading; reproduce on a device before fixing.
- `InvoiceSettingsScreen` does not reload settings on open. It uses the copy that the Settings tab (a tab that stays mounted) loaded on its first mount ([SettingsScreen.tsx:66-69](src/screens/settings/SettingsScreen.tsx#L66-L69)).
- Its form includes a hidden `nextInvoiceNumber` ([formMapping.ts:49](src/domain/business/formMapping.ts#L49)), and `saveInvoiceSettings` writes it straight to the DB ([SqliteBusinessRepository.ts:234](src/data/business/SqliteBusinessRepository.ts#L234)).
- `invoiceStore.create` advances the DB counter atomically but does **not** refresh the settings or profile stores.
- **Scenario:** open Settings (counter 5) → create 3 invoices (DB counter 8) → Settings → Invoice Settings → change currency → Save → DB counter set back to **5** → next invoice reserves `…-5`, which already exists → unique index ([schema.ts:241](src/data/db/schema.ts#L241)) rejects it → the user sees "This invoice could not be saved" until the counter passes 8 again.
- The same write-back exists in `saveProfile` ([SqliteBusinessRepository.ts:177](src/data/business/SqliteBusinessRepository.ts#L177)) and `settingsWithTemplate` ([formMapping.ts:88](src/domain/business/formMapping.ts#L88)), but those screens reload first, so their window is small.
- **Recommended fix (needs your approval):** these save paths should never write `next_invoice_number`. Only `reserveNextInvoiceNumber()` should change it.

**C-2: Prices start at `0`, so "required price" can never fail.** Verified.
- New manual invoice lines and new catalog items show `0` in the price box. Saving without typing anything produces a 0.00 line. Combined with catalog lines, a 0.00 invoice can be issued.
- **Fix:** start the price field blank. Optionally confirm a deliberate 0.

### 🟠 High

- **H-1:** Instagram placeholder `@username` fails its own validation (verified in Node).
- **H-2:** Decimal comma rejected in every numeric field (price, quantity, measurements, tax, discount, payment). Many locales' `decimal-pad` shows `,`. Accept `,` as the decimal separator (normalise before validation). Reject thousands separators with a clear message: "Use numbers only, e.g. 1250.50".
- **H-3:** Future payment dates accepted (`maximumDate={null}`, no schema rule).
- **H-4:** App Lock can be enabled without verified device authentication. Possible lockout. *Unverified on device.*
- **H-5:** Editing a paid or part-paid invoice can drop its total below the amount already paid, with no warning.
- **H-6:** Support email env var named `EXPO_PUBLIC_SUPPORT_EMAIL` while the docs say `EXPO_PUBLIC_` is required. The feedback form may be permanently disabled in builds. *Unverified.*
- **H-7:** Catalog item measurements are required at item level (Weight/Length/Area/Volume). This forces fake data. Recommend optional (decision D3). If adopted, lines added from such items must then require the measurement on the line.

### 🟡 Medium

- **M-1:** False required markers (`*`): Edit Customer "Billing Email Address \*"; Custom line "Logistics & Dimensions" fields. Screen readers also announce "required".
- **M-2:** No max length on most free-text fields (address, tax ID, notes, terms, description, SKU, reference, custom unit, owner name, address parts).
- **M-3:** Phone accepts letters and stores them.
- **M-4:** Due date: picker minimum is today instead of the invoice date; no "Clear"; duplicate keeps "Net 30" terms with no due date.
- **M-5:** Backup restore accepts negative, zero or out-of-range financial values that the forms would reject.
- **M-6:** Percent fields have unlimited decimal places; a 100 % discount produces a free line silently.
- **M-7:** UK-specific tax presets and placeholders shown to all users; default currency USD.
- **M-8:** Misleading helper text "Automated invoices… will be sent here" on customer email.
- **M-9:** Custom unit modal: no error handling on save failure; a cross-family unit can be added and then rejected later; no max length.
- **M-10:** The "at least one line" rule is enforced only in the UI, not in `invoiceStore.create/update`.

### ⚪ Low

- Item form has no Time unit even though `relevantFields` lists it.
- Quantity stepper can reach 0 (validation catches it).
- Item search placeholder mentions a non-existent "category".
- Unused `CustomerFormFields` component.
- Over-balance message shows `123.40` without a currency symbol; payment min-date message shows ISO date.
- No sensible year range on dates (picker mitigates).

---

## 16. Prioritised recommendations (nothing implemented; awaiting approval)

| Priority | Recommendation | Files involved |
|---|---|---|
| **Critical** | Stop Invoice Settings, Business and Template saves from writing `next_invoice_number` (C-1) | `SqliteBusinessRepository.ts`, `InMemoryBusinessRepository.ts`, `business/formMapping.ts`, `combinedForm.ts`, `business/validation.ts` |
| **Critical** | Start unit price and item price blank; confirm a deliberate 0 (C-2) | `invoice/types.ts`, `invoice/formMapping.ts`, `item/types.ts`, `item/formMapping.ts` |
| **High** | Accept decimal comma in all numeric inputs (H-2) | `numericLimits.ts`, `invoice/validation.ts`, `item/validation.ts`, `payment/validation.ts`, `business/validation.ts` |
| **High** | Block future payment dates (UI + schema) (H-3) | `PaymentFormFields.tsx`, `payment/validation.ts` |
| **High** | Fix Instagram handle validation or placeholder (H-1) | `businessCard/validation.ts`, `EditBusinessScreen.tsx` |
| **High** | Require a successful test authentication before enabling App Lock (H-4) | `SecurityScreen.tsx`, `securityStore.ts` |
| **High** | Warn or block when an edit makes a paid invoice's total < amount paid (H-5) | `invoiceStore.ts`, `InvoiceReviewScreen.tsx` |
| **High** | Confirm the support-email env var name in a production build (H-6) | `feedback.ts`, `.env.example` |
| **High** | Decide D3; if optional, make catalog measurements optional and require them on the line | `item/validation.ts`, `ItemFormFields.tsx`, `CreateInvoiceItemsScreen.tsx` |
| **Medium** | Remove false `*` markers (M-1) | `EditCustomerScreen.tsx`, `InvoiceLineFormFields.tsx` |
| **Medium** | Add max lengths: names 120–160, address 300, tax ID 30, SKU 64, unit 15, reference 100, notes/terms/description 1,000 (M-2) | all `domain/*/validation.ts` |
| **Medium** | Phone: allow only digits, spaces, `+ - ( )` (M-3) | `businessCard/validation.ts` |
| **Medium** | Due date: minimum = invoice date, add Clear, keep in sync with Terms (M-4) | `InvoiceDetailsFormFields.tsx`, `DateField.tsx`, `invoiceDraftStore.ts` |
| **Medium** | Reuse form limits in the restore schema (M-5) | `backup/validation.ts` |
| **Medium** | Limit percent decimals; confirm 100 % discount (M-6) | `invoice/validation.ts`, `item/validation.ts`, `business/validation.ts` |
| **Medium** | Region-neutral presets, placeholders and default currency (M-7) | `ItemFormFields.tsx`, customer screens, `combinedForm.ts` |
| **Medium** | Correct the customer-email helper text (M-8) | `CreateCustomerScreen.tsx`, `EditCustomerScreen.tsx` |
| **Medium** | Harden the custom unit modal (M-9) | `UnitOptionPicker.tsx`, `customUnits.ts` |
| **Medium** | Enforce ≥ 1 line in the store (M-10) | `invoiceStore.ts` |
| **Low** | Items in §15 Low | various |
| **Future / optional** | "Tax region" setting enabling country-specific fields (§14) | new |

### Suggested short validation messages (for 70+ users)

| Situation | Message |
|---|---|
| Empty required text | "Please enter the {field}." |
| Price blank | "Enter a price." |
| Number format | "Use numbers only, e.g. 12.50" |
| Above maximum | "That number is too large." (keep the current exact limit as a second line) |
| Phone | "Use digits only, e.g. +44 7700 900123" |
| Email | "Check the email, e.g. name@example.com" |
| Future payment | "The payment date can't be in the future." |
| Due before issue | "The due date must be on or after the invoice date." (current wording is fine) |
| 100 % discount | "This line will be free. Is that right?" (confirmation, not an error) |

---

## 17. Totals

| Metric | Count | Notes |
|---|---|---|
| **Forms / input surfaces inspected** | **30** | 20 with inputs: Edit Business, Invoice Settings, Invoice Templates, Invoice Type Selection, Custom Invoice Type, Create Customer, Edit Customer, Create Item, Edit Item, Invoice start/Items, Line Item editor, Invoice Review, Record Payment, Edit Payment, Add Custom Unit modal, Help & Feedback, Security, Backup, Cloud Backup, Theme picker. Plus 10 inspected with no editable inputs: Help & Support popup, Pricing, Account, Upgrade Storage, Refer & Earn, Digital Card, QR, Share Card, PDF Preview, Invoice-limit modal. Search bars are counted under fields. |
| **Input fields inspected** | **95** unique | Edit Business 15 · Invoice Settings 7 · Templates 1 · Type Selection 1 · Custom Type 1 · Create Customer 8 · Edit Customer 5 · Item (shared Create/Edit) 14 · Line editor 20 · Review (customer + 4) 5 · Payment (shared Record/Edit) 5 · Custom unit 1 · Feedback 2 · Security 2 · Backup 1 · Cloud 1 · Theme 1 · Search 5 |
| **Recommended Mandatory (always)** | **17** | Business Name, Base Currency, Customer Name (Create + Edit = 2), Item Name, Item Price mode, Item Price, Item Pricing Method, Line Item Name, Line Price mode, Line Unit/Total Price (active one), Invoice Customer, Invoice Date, ≥ 1 Line, Payment Amount, Payment Date, Payment Method, Feedback Message, Custom Unit Name. Settings choices that always have a value (invoice template, pricing method, theme, feedback category) are excluded. |
| **Recommended Optional** | **58** | All contact, address, social, notes, terms, SKU, description, tax %, discount %, default tax, payment terms, reference, catalog measurements (if D3 is approved), toggles, search bars. |
| **Recommended Conditional** | **14** | Line: Quantity, Duration, Weight, Length, Width, Height, Total area/volume, measurement unit (by method and mode). Due date (by Terms). Business address and Tax ID (by tax region, future). Customer tax ID (future, B2B in VAT/GST region). App Lock (by device security). Lines from catalog needing a measurement (if D3 is approved). |
| *Remaining 6* | — | Read-only displays (invoice number, next sequence ×2) and auto-managed values (measurement mode, unit auto-defaults). No requirement applies. |
| **Missing / incorrect validation issues** | **31** | 2 Critical · 7 High · 10 Medium · 6 Low, plus 6 per-field gaps listed only in the tables (e.g. email lower-casing, prefix characters, date year range). |
| **Critical financial / data-integrity risks** | **2 Critical + 4 High** | C-1, C-2; H-2, H-3, H-5, H-7 (financial). H-1, H-4, H-6 are UX/access. |

---

## 18. Could not be verified by static reading

1. **H-4:** whether `expo-local-authentication` fails or succeeds on a device with **no** passcode and no biometrics. Needs a physical-device test.
2. **H-6:** whether `process.env.EXPO_PUBLIC_SUPPORT_EMAIL` is inlined in an EAS/production build. Needs a build test.
3. **C-1:** the exact reproduction path on a device. The code path is clear, but the stale-store timing should be confirmed by a tester before the fix is approved.
4. Whether the Custom Invoice Type builder shows a hint when no quantity-type field is selected.
5. Whether the native date picker exposes any clear/reset control (none found in `DateField.tsx`).
6. Exact PDF rendering of very long free text (no max lengths). The layout impact is not tested.
7. Legal requirements in §14 are summarised for decision-making. Confirm them with a local accountant before making any field mandatory for a region.

---

*End of audit. No files other than this report were created or modified. Awaiting your approval before any implementation.*

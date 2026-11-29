# Metriqo Invoice: Final Real-Device Test Plan

**App:** Metriqo Invoice v1.0.8 (`com.metriqo.invoice`)
**Covers:** every feature built from 1 Aug 2026 to 29 Nov 2026 (108 commits, `b5a716c` to `f6f82ba`)
**Replaces:** `METRIQO_FINAL_RELEASE_TEST_FLOW.md` as the final run. That file is still valid; this one adds exact expected numbers for every calculation.

## How to use this plan

- Install a **release AAB from the Google Play internal testing track**. Do not use Expo Go or a dev build: purchases, Google Sign-In and Drive only behave like production in a Play-signed build.
- The plan is **one straight sequence**, in the order a real user goes: install → business → customers → items → invoices → payments → dashboard → PDF → backup → account. Run Phase 1 to Phase 22 **in order, without skipping**. Each phase uses data from the ones before it.
- For every row, write **Pass** or **Fail**. For every Fail, take a screenshot and write what you saw.
- 🔴 = release blocker. Any 🔴 Fail stops the release.
- **CP** = checkpoint. Stop and compare the screen with the numbers given. Do not continue past a failed checkpoint, because every later number depends on it.
- Every expected amount was produced by running the app's own calculation code on these exact inputs. If the phone shows a different number, the phone is wrong.

### What you need

| Item | Why |
|---|---|
| Phone 1: main Android phone with fingerprint or face unlock | Main run (Phases 2–20) |
| Phone 2: second Android phone (or emulator with Play Store) | Restore, same-plan and upgrade tests |
| Google account **A** (owner) and **B** (second account), both Play **license testers** | Sign-in, isolation, test purchases |
| Email app and WhatsApp on phone 1 | Sharing, support email, account deletion |
| A laptop or second device to open PDFs | PDF checks |

**Write down "T" = today's date on the phone** when you start. Some steps use T−40, T−10 and T+30.

### The sequence at a glance

| Phase | What | Invoices created |
|---|---|---|
| 1 | Build gate | |
| 2 | Install and first run | |
| 3 | Business creation | |
| 4 | Invoice settings | |
| 5 | Customers | |
| 6 | Items | |
| 7 | Invoice creation: calculation lab (8 pricing methods) | INV-01 to INV-08 |
| 8 | Free plan limit | (9th blocked) |
| 9 | Sign in and buy a plan | |
| 10 | Custom pricing method invoice | INV-09 |
| 11 | Input validation and limits | none saved |
| 12 | Payments and cancel | INV-10 to INV-14 |
| 13 | Dashboard and customer totals | |
| 14 | Edit, duplicate, frozen details | INV-15 (deleted) |
| 15 | Currency | INV-16 |
| 16 | PDF and sharing | |
| 17 | App lock, backup and restore | |
| 18 | Help and other screens | |
| 19 | Device and edge cases | |
| 20 | Sign out, account isolation, account deletion | |
| 21 | Plan changes, restore purchases, cancel subscription | |
| 22 | Upgrade test (phone 2) and store checklist | |

---

## Phase 1. Build gate 🔴 (before installing)

| # | Check | Expected | 🔴 |
|---|---|---|---|
| 1.1 | `npx tsc --noEmit` | 0 errors | 🔴 |
| 1.2 | `npx jest` | All suites pass | 🔴 |
| 1.3 | EAS `production` env: every `EXPO_PUBLIC_*` value from `.env.example` set | RevenueCat `goog_` key, Google Web client ID, 8 product IDs, support email, invoice limits | 🔴 |
| 1.4 | Limits in EAS: Free **8**, Starter 15, Business 40, Pro 100, Unlimited `unlimited` | Same numbers as the store listing | 🔴 |
| 1.5 | `app.json` version 1.0.8, `versionCode` higher than the last Play upload | Play Console accepts the AAB | 🔴 |
| 1.6 | Google Cloud: Android OAuth client has the Play App Signing SHA-1 | Sign-in works in the Play build | 🔴 |
| 1.7 | RevenueCat: 8 products on entitlement `metriqo_premium`, in the current Offering | Pricing screen shows store prices | 🔴 |

## Phase 2. Install and first run

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 2.1 | Install from Play internal track, open | App fades in (about 0.7 s), no white flash, no crash | 🔴 |
| 2.2 | Onboarding tour: go through every page | Every page renders, ends on Dashboard | |
| 2.3 | Kill and reopen | Tour does not show again | |
| 2.4 | Dashboard empty state | All money tiles `$0.00`, empty-state card with New invoice button | |
| 2.5 | Bottom tab bar: Dashboard, Invoices, Customers, Settings | Each opens. Tab bar also shows on detail screens. Each tab keeps its own back history | |
| 2.6 | Header profile icon | Guest state with Sign In option | |
| 2.7 | App icon on home screen and in recent apps | Light Metriqo logo, not cropped | |
| 2.8 | Settings → bottom of screen | Version **1.0.8** | |
| 2.9 | Stay a **guest** until Phase 9 | Nothing asks you to sign in | 🔴 |

## Phase 3. Business creation

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 3.1 | Before any business setup, Dashboard → New invoice | You are sent to set up the business profile first. No invoice flow starts | 🔴 |
| 3.2 | Business profile: save with empty business name | "Business name is required." Nothing saved | |
| 3.3 | Bad email `abc@` | "Enter a valid email address." | |
| 3.4 | Fill everything: name `acme traders`, address `12 main street, lahore`, phone, email, website, tax ID. Pick a **logo** from gallery | Photo permission text: "Allow Metriqo to access your photos so you can set your business logo." Logo saves and shows | 🔴 |
| 3.5 | Invoice prefix: type 13 characters | "Keep the prefix short (max 12 characters)." | |
| 3.6 | Next invoice number: `0`, then `1.5`, then `abc` | "Must be 1 or more." / "Must be a whole number." / "Enter a whole number." | |
| 3.7 | Set prefix `INV`, next number `1`, currency **USD**, save | Preview shows **INV-01** | 🔴 |
| 3.8 | Note the 6-digit business code. Kill app, reopen, edit the profile, save again | Business code **never changes** | |

**CP-3: invoice number format.** Change the prefix, read the preview, then set it back.

| Prefix | Next number | Preview must show |
|---|---|---|
| `INV` | 1 | `INV-01` |
| `INV-` | 2 | `INV-02` (no double dash) |
| `INV/` | 9 | `INV/09` |
| `INV` | 99 | `INV-99` |
| `INV` | 100 | `INV-100` |
| `ACME 2026` | 5 | `ACME 2026-05` |
| *(empty)* | 3 | `INV-03` (empty prefix becomes `INV-`) |

**Set back to prefix `INV`, next number `1` before Phase 4.** 🔴

## Phase 4. Invoice settings

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 4.1 | Settings → Invoice settings → Default tax `100.5` | "Enter a tax rate between 0 and 100." | |
| 4.2 | Default tax **empty**, payment terms **Net 30**, template **Classic**, save | Saved | |
| 4.3 | Currency picker | Only valid ISO 4217 codes (search "PKR", "EUR"); free text not accepted | |
| 4.4 | Templates: open Classic, Modern, Compact | Each preview renders; choice survives restart | |
| 4.5 | Appearance: Light, Dark, System default | Every screen readable, no white-on-white or black-on-black text. System follows phone setting live | |
| 4.6 | Digital business card: edit, view, QR code, share card | Card shows business info. QR scans on phone 2. Share sheet opens | |

## Phase 5. Customers

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 5.1 | Create **Calc Customer**, all fields, address `45 garden town, lahore` | Appears in list | 🔴 |
| 5.2 | Create **Dashboard Co** | Appears in list | 🔴 |
| 5.3 | Create with empty name, then bad email | Blocked with a clear message | |
| 5.4 | Create **Delete Me**, then delete it | Deleted after confirmation | |
| 5.5 | Search, filter chips (single scrollable row) | Live filtering works | |
| 5.6 | Customer detail: Call, Email, WhatsApp, Website, Maps | Each opens the right app with the right value | |
| 5.7 | Edit Calc Customer phone, save | Change shows on detail and list | |

## Phase 6. Items (catalog)

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 6.1 | **Widget**: General method, price 19.99, tax 7 | Saves; returns to Items | |
| 6.2 | **Zero Tax Item**: General, price 10, tax **0** | Saves | |
| 6.3 | **No Tax Item**: General, price 10, tax **empty** | Saves | |
| 6.4 | **Package**: General, price mode **Total item price** 250 | Saves as a whole-item price | |
| 6.5 | One item each for Weight, Length, Area, Volume, Time, Service | Each has its own unit dropdown (kg/g/lb/oz; m/cm/mm/ft/in/yd; minute/hr/day (8 hr)/week (40 hr)) | |
| 6.6 | Unit dropdown → **All Units**, and add a custom unit (`roll`) | Custom unit saved and offered again next time | |
| 6.7 | Edit and search items | Works | |

---

## Phase 7. Invoice creation: calculation lab 🔴

### How the app calculates (what you are checking)

1. **Line subtotal** = billable quantity × unit price, worked out exactly, then rounded **half-up** to cents once (0.125 → 0.13).
   - General, Quantity, Service, Custom: billable quantity = Quantity
   - Weight = Weight. Length = Length. Time = Duration
   - Area = Length × Width. Volume = Length × Width × Height
   - **Enter Total** tab (Area, Volume): = the total you type; dimensions are ignored
   - **Total item price** mode: subtotal = the total you type; **not** multiplied by the quantity
2. **Discount** = subtotal × discount %, rounded to cents.
3. **Tax** = (subtotal − discount) × tax %, rounded to cents. Tax is on the discounted amount.
4. **Line total** = subtotal − discount + tax.
5. **Invoice totals** = sum of the already-rounded line values.
6. Units are labels only. **No conversion** (90 minutes at 1.25 per minute = 112.50).

### Where to check every number

For **every line**, the numbers must be identical in all 5 places:
1. Line editor live preview (while typing)
2. Create Invoice Items list
3. Review screen totals
4. Invoice Detail screen
5. PDF preview

**Before each invoice:** Settings → Invoice type → choose the method in the heading. Customer: **Calc Customer**. Dates: defaults (issue T, due T+30).

### 7.1 INV-01: General

| Line | Item | Qty | Unit price | Disc % | Tax % | Subtotal | Discount | Tax | **Line total** | What it proves |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Rounding fix | 3 | 333.335 | 0 | 0 | 1,000.01 | 0.00 | 0.00 | **1,000.01** | 1000.005 rounds **up** (old bug gave 1,000.00) |
| 2 | Disc and tax | 2 | 49.99 | 10 | 8.25 | 99.98 | 10.00 | 7.42 | **97.40** | Tax is on 89.98, not 99.98 |
| 3 | Order check | 100 | 1 | 10 | 10 | 100.00 | 10.00 | 9.00 | **99.00** | Discount before tax (not 100.00) |
| 4 | Half cent | 1 | 0.125 | 0 | 0 | 0.13 | 0.00 | 0.00 | **0.13** | Half-up; 4-decimal price allowed |
| 5 | Tax half cent | 1 | 10.10 | 0 | 5 | 10.10 | 0.00 | 0.51 | **10.61** | Tax 0.505 rounds up |
| 6 | **Package** from catalog, qty set to 4 | 4 | *(total 250)* | 0 | 10 | 250.00 | 0.00 | 25.00 | **275.00** | Total price is **not** × 4 |

| # | Check | Expected |
|---|---|---|
| 7.1.a | Line 1 unit price display | `$333.335` (not $333.34) |
| 7.1.b | Line 4 unit price display | `$0.125` |
| 7.1.c | Line 6 | Shows the quantity beside "Total item price", not a unit price |

**CP-7.1:** Subtotal **$1,460.22**, Discount **$20.00**, Tax **$41.93**, Grand total **$1,482.15**. Number **INV-01**. 🔴

### 7.2 INV-02: Quantity

| Line | Qty | Unit price | Disc % | Tax % | Subtotal | Tax | **Line total** | What it proves |
|---|---|---|---|---|---|---|---|---|
| 1 | 12 | 2.50 | 0 | 5 | 30.00 | 1.50 | **31.50** | Basic |
| 2 | 0.5 | 19.99 | 0 | 0 | 10.00 | 0.00 | **10.00** | 9.995 rounds up |
| 3 | 1 | 0.3333 | 0 | 0 | 0.33 | 0.00 | **0.33** | |
| 4 | 1 | 0.3333 | 0 | 0 | 0.33 | 0.00 | **0.33** | |
| 5 | 1 | 0.3333 | 0 | 0 | 0.33 | 0.00 | **0.33** | Lines 3+4+5 = 0.99, **not** 1.00 |

**CP-7.2:** Subtotal **$40.99**, Discount **$0.00**, Tax **$1.50**, Grand total **$42.49**. Number **INV-02**. 🔴

### 7.3 INV-03: Weight

| Line | Weight | Unit | Price per unit | Disc % | Tax % | Subtotal | Discount | Tax | **Line total** |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 25 | kg | 3.00 | 12.5 | 0 | 75.00 | 9.38 | 0.00 | **65.62** |
| 2 | 2.345 | kg | 7.99 | 0 | 5 | 18.74 | 0.00 | 0.94 | **19.68** |

Display must read `25 kg` and `2.345 kg` (not 2.35).

**CP-7.3:** Subtotal **$93.74**, Discount **$9.38**, Tax **$0.94**, Grand total **$85.30**. 🔴

### 7.4 INV-04: Length

| Line | Length | Unit | Price per unit | Subtotal | **Line total** |
|---|---|---|---|---|---|
| 1 | 15 | m | 4 | 60.00 | **60.00** |
| 2 | 10.5 | m | 12.345 | 129.62 | **129.62** (129.6225 rounds down) |

**CP-7.4:** Subtotal **$189.62**, Discount **$0.00**, Tax **$0.00**, Grand total **$189.62**. 🔴

### 7.5 INV-05: Area (Calculate and Enter Total tabs)

| Line | Tab | Inputs | Price | Tax % | Line shows | Subtotal | Tax | **Line total** |
|---|---|---|---|---|---|---|---|---|
| 1 | Calculate | L 5, W 4, m | 25 | 20 | `5 m × 4 m = 20 m²` | 500.00 | 100.00 | **600.00** |
| 2 | Calculate | L 10.5, W 8.25, ft | 3.99 | 0 | `10.5 ft × 8.25 ft = 86.625 ft²` | 345.63 | 0.00 | **345.63** |
| 3 | Enter Total | Type L 10.5, W 8.25, switch to **Enter Total**, Total area 86.63, ft | 3.99 | 0 | `86.63 ft²` only | 345.65 | 0.00 | **345.65** |

Lines 2 and 3 are both correct: 86.625 × 3.99 = 345.63; 86.63 × 3.99 = 345.65.

| # | Check | Expected |
|---|---|---|
| 7.5.a | Line 3: switch to Enter Total after typing dimensions | Total area prefilled with the calculated area |
| 7.5.b | Line 3: switch back to Calculate | Old dimensions still there; total back to 345.63. Then set Enter Total 86.63 again |
| 7.5.c | Enter Total with 0 | "Enter a total area greater than 0." |
| 7.5.d | Calculate with width empty | "Enter a width greater than 0." |

**CP-7.5:** Subtotal **$1,191.28**, Discount **$0.00**, Tax **$100.00**, Grand total **$1,291.28**. 🔴

### 7.6 INV-06: Volume

| Line | Tab | Inputs | Price | Disc % | Tax % | Line shows | Subtotal | Discount | Tax | **Line total** |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Calculate | L 2, W 1.5, H 0.75, m | 80 | 5 | 15 | `2 m × 1.5 m × 0.75 m = 2.25 m³` | 180.00 | 9.00 | 25.65 | **196.65** |
| 2 | Enter Total | Total volume 3.5, m | 120 | 0 | 0 | `3.5 m³` | 420.00 | 0.00 | 0.00 | **420.00** |
| 3 | Calculate | L 1.234567, W 2.5, H 1, m | 10 | 0 | 0 | `… = 3.086418 m³` | 30.86 | 0.00 | 0.00 | **30.86** |

Line 3: switch to Enter Total; prefilled total must be `3.086418` with no validation error. Switch back to Calculate before saving.

**CP-7.6:** Subtotal **$630.86**, Discount **$9.00**, Tax **$25.65**, Grand total **$647.51**. 🔴

### 7.7 INV-07: Time

| Line | Duration | Unit | Rate | Tax % | Subtotal | Tax | **Line total** | What it proves |
|---|---|---|---|---|---|---|---|---|
| 1 | 7.5 | hr | 45 | 17 | 337.50 | 57.38 | **394.88** | Tax 57.375 rounds up |
| 2 | 90 | minute | 1.25 | 0 | 112.50 | 0.00 | **112.50** | No unit conversion |

Labels must read **Duration** and **Rate per time unit**.

**CP-7.7:** Subtotal **$450.00**, Discount **$0.00**, Tax **$57.38**, Grand total **$507.38**. 🔴

### 7.8 INV-08: Service

| Line | Qty | Service price | Disc % | Tax % | Subtotal | Discount | Tax | **Line total** | What it proves |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 | 1,500 | 100 | 18 | 1,500.00 | 1,500.00 | 0.00 | **0.00** | 100% discount gives no tax |
| 2 | 1 | 1,500 | 15 | 18 | 1,500.00 | 225.00 | 229.50 | **1,504.50** | |

Labels: **Service name**, **Service price**.

**CP-7.8:** Subtotal **$3,000.00**, Discount **$1,725.00**, Tax **$229.50**, Grand total **$1,504.50**. 🔴

## Phase 8. Free plan limit (still guest, still Free) 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 8.1 | Settings → Plans: usage meter | `8 of 8 invoices used this month`, "Resets 1 <next month>" | 🔴 |
| 8.2 | Dashboard → New invoice (9th) | Invoice limit modal. No invoice flow starts | 🔴 |
| 8.3 | Invoices list | INV-01 to INV-08, no gaps, no random digits | 🔴 |

**CP-8: Dashboard** (all 8 unpaid, due T+30): Total sales **$5,750.23**, Collected **$0.00**, Outstanding **$5,750.23**, Overdue **$0.00**. Breakdown: **8 total invoices**, Paid (0), Pending (8), Late (0). 🔴

## Phase 9. Sign in and buy a plan 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 9.1 | As guest, Plans → tap a paid plan | Asked to sign in first. Cancel the Google sheet: **no** purchase starts, no error loop | 🔴 |
| 9.2 | Sign in with airplane mode on | Clear offline message, app still usable | |
| 9.3 | Profile icon → Sign in with **account A** | Name and photo show; all 8 invoices still there (guest data now belongs to A) | 🔴 |
| 9.4 | Plans screen | Free, Starter, Business, Pro, Unlimited in one row, equal-height cards, monthly/yearly toggle, **store prices in local currency** | 🔴 |
| 9.5 | Limits on cards | Free 8, Starter 15, Business 40, Pro 100 invoices / month, Unlimited "Unlimited invoices" | 🔴 |
| 9.6 | Yearly savings badge | (12 × monthly − yearly) ÷ (12 × monthly) from store prices. With fallback USD ($5/mo, $48/yr): **20%, save $12** | |
| 9.7 | Airplane mode, open Plans | Fallback prices: Starter $5 / $48, Business $10 / $96, Pro $15 / $144, Unlimited $20 / $192. No crash | |
| 9.8 | Buy and cancel the Play sheet | "Cancelled" message, plan unchanged | |
| 9.9 | Test card "always declines" | Clear failure message, plan unchanged | |
| 9.10 | Buy **Starter monthly**, "Test card, always approves" | Success. **Starter · Monthly**. Meter `8 of 15` | 🔴 |
| 9.11 | Upgrade Starter → **Unlimited monthly** | Play replacement sheet; app shows **Unlimited**; meter "Unlimited" | 🔴 |

## Phase 10. Custom pricing method invoice

Settings → Invoice type → **Custom**. Default fields must be **Item, Quantity, Unit price, Tax**. Turn on **Discount**. Customer: Calc Customer.

| Line | Qty | Price | Disc % | Tax % | Subtotal | Discount | Tax | **Line total** |
|---|---|---|---|---|---|---|---|---|
| 1 | 3 (manual line) | 19.99 | 0 | 7 | 59.97 | 0.00 | 4.20 | **64.17** |
| 2 | 2, price mode **Total item price** 99.99 | *(total 99.99)* | 5 | 13 | 99.99 | 5.00 | 12.35 | **107.34** |

Also: try adding catalog item **Widget** (made for General): it must be refused as an incompatible pricing method.

**CP-10:** Subtotal **$159.96**, Discount **$5.00**, Tax **$16.55**, Grand total **$171.51**. Number **INV-09**. 🔴

**CP-10b: Dashboard:** Total sales **$5,921.74**, Outstanding **$5,921.74**, Collected **$0.00**, Overdue **$0.00**, 9 total invoices, Pending (9). 🔴

Set Invoice type back to **General**.

## Phase 11. Input validation and limits

Start a new General invoice for any customer. **Do not save**; leave the draft at the end (11.21).

| # | Field | Type | Expected message |
|---|---|---|---|
| 11.1 | Quantity | `100000000` | "Quantity can't be more than 99,999,999." |
| 11.2 | Quantity | `1.1234567` | "Quantity can have at most 6 decimal places." |
| 11.3 | Quantity | `-5` | "Quantity can't be negative." |
| 11.4 | Quantity | `abc` | "Enter a valid quantity." |
| 11.5 | Quantity | `0` | "Enter a quantity greater than 0." |
| 11.6 | Quantity | *(empty)* | "Quantity is required." (never saved as 1) |
| 11.7 | Quantity | `1,5` (comma) | "Enter a valid quantity." (see 19.3) |
| 11.8 | Unit price | `1.12345` | "Unit price can have at most 4 decimal places." |
| 11.9 | Unit price | *(empty)* | "Enter a valid unit price." |
| 11.10 | Unit price | `0` | **Accepted** (line total 0.00) |
| 11.11 | Tax % | `100.01` | "Enter a percentage between 0 and 100." |
| 11.12 | Discount % | `101` | "Enter a percentage between 0 and 100." |
| 11.13 | Qty `99999999` × price `101` | | "This line's total can't be more than 9,999,999,999.99." |
| 11.14 | Item name empty / 161 chars | | "Item name is required." / "Item name is too long." |
| 11.15 | Total item price mode, total empty | | "Enter a valid total item price." |
| 11.16 | Qty 99,999,999 × price 99.99 (valid) | | Line total **$9,998,999,900.01**, fully visible on a small screen |
| 11.17 | Description 300+ chars, emoji, Urdu (`قالین`) | | Accepted |
| 11.18 | With TalkBack on, touch each field | | Each field reads its name aloud |

Every message appears **under its field**, in plain words. The preview never shows `NaN`, `Infinity` or `1e+21`.

**Default tax and catalog prefill.** Settings → Invoice settings → Default tax **5**, then add to the draft:

| # | Add | Tax prefilled with |
|---|---|---|
| 11.19a | A manual line | **5** |
| 11.19b | **Widget** (tax 7) | **7** (item rate wins) |
| 11.19c | **Zero Tax Item** (tax 0) | **0** (explicit 0 wins) |
| 11.19d | **No Tax Item** (tax empty) | **5** |
| 11.19e | The Weight item | Refused (incompatible pricing method) |

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 11.20 | Remove those lines. Add two lines of 1 × 6,000,000,000 and tap Save | Refused: "This invoice's total can't be more than 9,999,999,999.99. Reduce the amounts or split the work across invoices." | |
| 11.21 | Leave the draft with Back | No invoice saved, no crash. Next new invoice is still **INV-10** | 🔴 |
| 11.22 | Set Default tax back to **empty** | | |

## Phase 12. Payments and cancel

Customer: **Dashboard Co**. Method: **General**. Every line: qty 1, no discount, no tax.

### 12A. Create the invoices

| Invoice | Line price | Issue date | Due date | Expected number |
|---|---|---|---|---|
| D-1 | 1,000 | T | T+30 (default) | INV-10 |
| D-2 | 250 | **T−40** | **T−10** | INV-11 |
| D-3 | 400 | **T−40** | **T−10** | INV-12 |
| D-4 | 120 | T | T+30 | INV-13 |
| D-5 | 80 | T | T+30 | INV-14 |

| # | Check | Expected | 🔴 |
|---|---|---|---|
| 12.1 | While creating D-2, set due date before issue date | "Due date cannot be before the issue date." | |
| 12.2 | D-1 default due date | Exactly 30 days after T (T = 29 Nov 2026 gives 29 Dec 2026) | 🔴 |
| 12.3 | D-2 and D-3 badge | **Overdue** | 🔴 |
| 12.4 | Edit D-4 due date to T, look, then set back to T+30 | Due today = **Unpaid**, not Overdue | |

### 12B. Partial and full payment on D-1 (INV-10, $1,000.00)

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 12.5 | Record payment `0` | "Enter an amount greater than 0." | |
| 12.6 | Record `10.555` | "Amount can have at most 2 decimal places." | |
| 12.7 | Payment date T−1 | "Payment date can't be before the invoice date (YYYY-MM-DD)." | |
| 12.8 | Record **300**, Cash | Paid $300.00, Remaining **$700.00**, **Partial** | 🔴 |
| 12.9 | Record **200**, Bank transfer | Paid $500.00, Remaining **$500.00**, **Partial** | 🔴 |
| 12.10 | Record **500.01** | "Amount can't exceed the remaining balance (500.00)." Typed text stays | 🔴 |
| 12.11 | Edit the 300 payment to **800.01** | Refused (max **800.00** = 1,000 − 200) | |
| 12.12 | Edit the 300 payment to **800** | Paid $1,000.00, Remaining $0.00, **Paid** | 🔴 |
| 12.13 | Record payment button | **Not shown** on a fully paid invoice | 🔴 |
| 12.14 | Edit that payment back to **300** | Remaining **$500.00**, **Partial** | 🔴 |
| 12.15 | Delete the 200 payment, look, then record 200 (Bank transfer) again | After delete: Remaining $700.00. After re-record: $500.00 | |

### 12C. Other payments

| # | Invoice | Payment | Expected | 🔴 |
|---|---|---|---|---|
| 12.16 | D-3 / INV-12 ($400, overdue) | 150, Card | Still **Overdue**, remaining **$250.00** | 🔴 |
| 12.17 | D-4 / INV-13 ($120) | 120, PayPal | **Paid**, remaining $0.00 | 🔴 |
| 12.18 | D-2 / INV-11 ($250) | none | **Overdue**, remaining $250.00 | |

### 12D. Cancel (void) D-5

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 12.19 | Open INV-12 → Cancel invoice, read, tap **Keep invoice** | Dialog adds "$150.00 in payments is recorded on this invoice… cancelling does not refund them." Nothing changes | |
| 12.20 | INV-14 → Cancel invoice → confirm | **Cancelled** badge, toast "Invoice INV-14 cancelled" | 🔴 |
| 12.21 | On INV-14: edit, record payment | Both blocked: "This invoice is cancelled, so it can't be changed." | 🔴 |

### 12E. Payment history

| # | Check | Expected |
|---|---|---|
| 12.22 | Payment history | 4 payments: 300 Cash, 200 Bank transfer, 150 Card, 120 PayPal; total **$770.00** |
| 12.23 | Filter by each method | Only that method's payments |

## Phase 13. Dashboard and customer totals 🔴

**CP-13.1: Dashboard** (pull to refresh)

| Tile | Expected | Made of |
|---|---|---|
| **Total sales** | **$7,691.74** | 5,921.74 + 1,000 + 250 + 400 + 120 (cancelled INV-14 not counted) |
| **Collected** | **$770.00** | 500 + 150 + 120 |
| **Outstanding** | **$6,921.74** | 5,921.74 + 500 + 250 + 250 |
| **Overdue** | **$500.00** | unpaid part of INV-11 (250) + INV-12 (250) |
| Breakdown | **13 total invoices**: Paid (1), Pending (10), Late (2) | |
| Recent invoices | All invoices issued today, incl. cancelled INV-14 with its badge. Not INV-11/INV-12 (issued T−40) | |

No digits cut off on a narrow screen or at the largest font. 🔴

**CP-13.2: Customer detail, Dashboard Co:** Total billed **$1,770.00**, Total paid **$770.00**, Outstanding **$1,000.00**, Overdue **$650.00** ⚠️, Invoices **4**.

⚠️ The customer Overdue tile adds the **full total** of overdue invoices (250 + 400 = 650); the Dashboard adds only the **unpaid part** (500). See open item 1.

**CP-13.3: Customer detail, Calc Customer:** Total billed **$5,921.74**, Total paid **$0.00**, Outstanding **$5,921.74**, Overdue **$0.00**, Invoices **9**.

**13.4 Invoice list filters**

| Filter | Expected |
|---|---|
| All | 14 invoices |
| Unpaid | INV-01 to INV-09 |
| Partial | INV-10 |
| Paid | INV-13 |
| Overdue | INV-11, INV-12 |
| Cancelled | INV-14 |
| Search `INV-12` / `Dashboard` | Only INV-12 / only Dashboard Co invoices |

## Phase 14. Edit, duplicate, frozen details

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 14.1 | Edit INV-04: line 1 length 15 → 20 | Line total **$80.00**, grand total **$209.62**, number stays INV-04 | 🔴 |
| 14.2 | Dashboard | Total sales **$7,711.74**, Outstanding **$6,941.74** | 🔴 |
| 14.3 | Duplicate INV-02 | New **INV-15**, same lines, total **$42.49** | |
| 14.4 | Delete INV-15 | "Delete invoice "INV-15"? This cannot be undone." Gone; Dashboard back to 14.2 numbers | 🔴 |
| 14.5 | Edit Calc Customer address to `99 new road` | | |
| 14.6 | Open INV-01 detail and PDF | Still the **old** address `45 Garden Town, Lahore` | 🔴 |
| 14.7 | Start a new invoice for Calc Customer, check address, then leave with Back | New address shows; nothing saved | |

## Phase 15. Currency 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 15.1 | Settings → business currency **EUR** | | |
| 15.2 | Open INV-01 | Still **$1,482.15**, also in PDF | 🔴 |
| 15.3 | Create invoice General, 1 × 100, Dashboard Co | **INV-16** (INV-15 is never reused), **€100.00** | 🔴 |
| 15.4 | Dashboard | Total sales **€100.00**, Collected **€0.00**, Outstanding **€100.00**, Overdue **€0.00**. Note: "Totals are in EUR. 13 invoices in other currencies aren't included." Breakdown **14** total invoices | 🔴 |
| 15.5 | Currency back to **USD** | Total sales **$7,711.74**; note: "1 invoice in other currencies isn't included." | 🔴 |
| 15.6 | Customer detail Dashboard Co | ⚠️ If Total billed shows 1,870.00, USD and EUR are added together. See open item 2 | |
| 15.7 | Set currency to JPY, PKR, AED, GBP and look at an amount; then back to **USD** | `¥1,000.00`, `₨1,000.00`, `د.إ1,000.00`, `£3.00`. ⚠️ JPY shows 2 decimals | |

## Phase 16. PDF and sharing 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 16.1 | INV-01 PDF in Classic, Modern, Compact | Logo, business, customer, every line, totals exactly as CP-7.1, page numbers | 🔴 |
| 16.2 | Capitalisation | **Acme Traders**, **12 Main Street, Lahore**, **45 Garden Town, Lahore**, item names capitalised; Urdu unchanged | |
| 16.3 | INV-05 PDF | `10.5 ft × 8.25 ft = 86.625 ft²`; Enter Total line shows `86.63 ft²` only | 🔴 |
| 16.4 | INV-01 line 6 | Unit price column says "Total item price" (not $0.00) | |
| 16.5 | Make an invoice with 40+ lines (Unlimited plan), check its PDF, then **delete it** so later totals stay as in 14.2 | Several pages, no cut rows, "Page x of y" correct | |
| 16.6 | Share PDF | File name **INV-01.pdf** | 🔴 |
| 16.7 | Email with attachment; WhatsApp share | PDF attached, opens on the receiving phone | 🔴 |
| 16.8 | Print | System print dialog | |
| 16.9 | Open on laptop, print A4 | Readable, nothing cut off | |
| 16.10 | PDF error (e.g. full storage) | Helpful error with Retry, no raw exception | |
| 16.11 | Count shares since install: after the **3rd** | In-app review prompt once, never again | |

## Phase 17. App lock, backup and restore 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 17.1 | Security → App Lock + biometric on | Biometric prompt to confirm | |
| 17.2 | Background and reopen; kill and reopen | Lock screen each time; fingerprint/face unlocks | 🔴 |
| 17.3 | Cancel biometric | Stays locked; device PIN works | 🔴 |
| 17.4 | App Lock off | No lock on reopen | |
| 17.5 | Backup → Export | File created, share sheet, save to Files | 🔴 |
| 17.6 | Create a throwaway invoice, then Import the exported file | Data back to the export point (throwaway gone) | 🔴 |
| 17.7 | Cloud backup → Connect Google Drive (account A) | Account chooser, consent, Connected | 🔴 |
| 17.8 | Back up now | Success; entry in history | 🔴 |
| 17.9 | Auto backup on; edit a customer; wait **2–3 min** with app open | New automatic entry | 🔴 |
| 17.10 | No change; reopen app | **No** new backup | |
| 17.11 | Airplane mode, edit data | No error, no failed entry; network back on → backup runs | |
| 17.12 | Delete one backup from history | Removed | |
| 17.13 | Restore the latest backup | Every invoice, customer, payment, setting and logo match. **Re-check CP-13.1** (with 14.2 numbers: $7,711.74 USD) | 🔴 |
| 17.14 | Phone 2: fresh install, sign in A, restore from Drive | Full data, logo included. Next invoice number continues (no duplicate). Re-check Dashboard and CP-7.1 | 🔴 |

## Phase 18. Help and other screens

| # | Step | Expected |
|---|---|---|
| 18.1 | Help & Support popup → contact support | Email app opens to the configured support address |
| 18.2 | Help & Feedback | Opens; feedback email works |
| 18.3 | How to Use Metriqo | Every section loads |
| 18.4 | Refer & Earn | Works; no fake reward promise |
| 18.5 | Rate Metriqo | Opens Play listing / review sheet |
| 18.6 | Look for fake UI (Upgrade Storage, "coming soon", dead buttons) | Nothing misleading |
| 18.7 | Toasts | One shared toast at the top; plain words, no error codes |
| 18.8 | Delete Calc Customer (has invoices) | Explains why it can't be deleted |
| 18.9 | New invoice → quick-add a customer; then create a catalog item from the item picker | Each returns straight to Items. Leave the draft with Back |

## Phase 19. Device and edge cases 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 19.1 | Swipe the app away right after tapping Save on an invoice | Fully saved or not saved; never half. Retrying never makes a duplicate | 🔴 |
| 19.2 | Create an invoice at **11:30 pm** local time | Issue date = today's local date | 🔴 |
| 19.3 | Phone region with comma decimals (German, French) | Note the number-pad key. ⚠️ Only `.` is accepted; if the keypad has only `,`, decimals can't be typed | 🔴 |
| 19.4 | Arabic (RTL) | Layout usable, amounts readable | |
| 19.5 | Full offline session | Everything except sign-in, purchase and Drive works | 🔴 |
| 19.6 | Small 5" phone and a tablet | No clipped buttons, totals or names | |
| 19.7 | Largest system font | Text wraps, buttons tappable | |
| 19.8 | Keyboard on every form | Fields not hidden; bottom Save/Cancel bar reachable | |
| 19.9 | Back gesture on every screen | One step back; never exits mid-form | |
| 19.10 | Rotate | Stays portrait | |
| 19.11 | 200 invoices, 100 customers (still on Unlimited) | Smooth scrolling; Dashboard opens in under 2 s | |
| 19.12 | Set phone date to the 1st of next month; then set it back | Usage meter resets; invoices due before that date turn **Overdue** | |

## Phase 20. Sign out, account isolation, account deletion 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 20.1 | Sign Out (confirm) | All data still visible | 🔴 |
| 20.2 | Try: create/edit invoice, customer, item, payment, settings, cancel invoice, restore backup, delete backup | Each blocked with the read-only notice. Nothing changes | 🔴 |
| 20.3 | View invoices, share PDF, export backup | Allowed | |
| 20.4 | Sign in with **account B** | Refused: "The business data on this phone belongs to the Google account a••••@gmail.com… Nothing was changed." Still read-only | 🔴 |
| 20.5 | Kill app, reopen | Still read-only, still refuses B | 🔴 |
| 20.6 | Sign in with A | Data unchanged and editable | 🔴 |
| 20.7 | Settings → Account | Email, plan, sign-in state correct | |
| 20.8 | Delete Account → Cancel | Nothing happens | |
| 20.9 | Delete Account → Request | Email app: support address, subject `Metriqo Account Deletion Request`, body has email, plan, reference, version 1.0.8. Still signed in, data untouched | 🔴 |

## Phase 21. Plan changes, restore purchases, cancel subscription 🔴

Do this last on phone 1: it ends on the Free plan.

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 21.1 | Downgrade Unlimited → Business | Right plan once Play applies it | 🔴 |
| 21.2 | Monthly → yearly | Period label changes to Yearly | |
| 21.3 | Export a backup first. Uninstall, reinstall, sign in A, **Restore purchases** | Paid plan returns. Then restore the Drive backup: data back | 🔴 |
| 21.4 | Phone 2 (signed in A) | Same plan active | |
| 21.5 | Cancel in Play Store, wait for test expiry (about 5 min) | App drops to Free; data stays; meter shows Free limit | 🔴 |
| 21.6 | RevenueCat dashboard | Customer ID is a 64-character hash (not an email, not random); transactions recorded | |

## Phase 22. Upgrade test and store checklist 🔴

| # | Step | Expected | 🔴 |
|---|---|---|---|
| 22.1 | Phone 2 (clear storage first): install the version **live on Play**, create a business, 2 customers, 3 invoices, 1 payment | | |
| 22.2 | Update to 1.0.8 from the internal track | All data kept; old invoice numbers unchanged; next invoice continues without duplicate; no crash | 🔴 |
| 22.3 | Play Console Data safety form | Matches: Google account email, purchase history, on-device data, Drive backup | 🔴 |
| 22.4 | Privacy policy URL | Live; mentions Google Sign-In, Drive backup, RevenueCat | 🔴 |
| 22.5 | Account deletion URL / instructions in Play Console | Filled in | 🔴 |
| 22.6 | 8 subscription products | **Active**, correct prices and base plans | 🔴 |
| 22.7 | Store screenshots and text | Match the app and the limits (8 / 15 / 40 / 100 / unlimited) | |
| 22.8 | Pre-launch report | No crashes, no accessibility blockers | |
| 22.9 | Staged rollout | 10–20% first, with crash monitoring | |

---

# Feature coverage map (1 Aug – 29 Nov 2026)

| Built | Feature | Tested in phase |
|---|---|---|
| Sep | Invoices, customers, items, payments, dashboard UI | 5, 6, 7, 12, 13 |
| Sep | Pricing methods, custom units, payment-date rule, PDF item table | 7, 10, 6.6, 12.7, 16 |
| Sep | Total item price ("full price") mode | 7.1 line 6, 10 line 2, 16.4 |
| Sep–Oct | RevenueCat subscriptions, plan screens, env product IDs | 1.3, 9, 21 |
| Oct | R8 minify / resource shrinking | 1, whole run on release build |
| Oct | Version in Settings, app icon, fade-in launch | 2.1, 2.7, 2.8 |
| Oct | Tab bar, filter chips, empty states, floating button, bottom action bar, shared toast | 2.4, 2.5, 5.5, 13.4, 18.7, 19.8 |
| Oct | Each invoice keeps its own currency | 15 |
| Oct | Backup export/import (v2 format) | 17.5, 17.6 |
| Nov | Free plan 8 invoices/month, usage meter | 8, 9.5, 9.10 |
| Nov | Frozen party details | 14.5–14.7 |
| Nov | Subscription sync and identity fixes | 9, 21 |
| Nov | Google Drive automatic backup | 17.7–17.14 |
| Nov | Refer & Earn, onboarding, How to Use, Rate Metriqo, Help & Feedback | 2.2, 16.11, 18 |
| Nov | Light / Dark / System themes | 4.5 |
| Nov | QA bug fixes BUG-02 to BUG-19, touch targets, contrast | 11, 12.10, 12.13, 16.10, 18.8, 18.9, 19.7 |
| Nov | Cancel / void invoice | 12D, 13 |
| Nov | Capitalised names and addresses on PDF | 16.2 |
| Nov | Calculate / Enter Total measurement tabs | 7.5, 7.6 |
| Nov | Help & Support popup, business profile required, All Units, support email | 3.1, 6.6, 18.1 |
| Nov | Save-failure logging, no duplicate on retry | 19.1 |
| Nov | Fixed business code | 3.8 |
| Nov | Exact decimal pricing (1-cent fixes) | 7.1 lines 1, 4, 5; 7.2 line 2; 7.7 line 1 |
| Nov | Dashboard never mixes currencies | 15.4, 15.5 |
| Nov | PDF shared under invoice number | 16.6 |
| Nov | INV-01 numbering, restart at 01 | CP-3, 8.3, 14.4, 15.3, 22.2 |
| Nov | Google Sign-In, account isolation, account deletion | 9.1–9.3, 20 |

---

# Open items to decide before release

| # | Item | Where seen | Decision needed |
|---|---|---|---|
| 1 | Customer "Overdue" = full total of overdue invoices; Dashboard "Overdue" = unpaid part | CP-13.2 ($650 vs $500) | Accept or fix |
| 2 | Customer summary may add different currencies together | 15.6 | Accept or fix |
| 3 | Comma decimal input is rejected | 11.7, 19.3 | Blocker if the keypad shows only `,` in target regions |
| 4 | JPY and other zero-decimal currencies show `.00` | 15.7 | Accept or fix |
| 5 | Deleting an invoice does not give back a Free slot that month | 8 | Confirm rule and store text |
| 6 | A $0.00 invoice (100% discount on every line) stays Unpaid/Overdue forever | 7.8 line 1 | Accept or fix |

---

# Sign-off

| Phase | Result | Fails (IDs) | Tester | Date |
|---|---|---|---|---|
| 1 Build gate | | | | |
| 2 Install and first run | | | | |
| 3 Business creation | | | | |
| 4 Invoice settings | | | | |
| 5 Customers | | | | |
| 6 Items | | | | |
| 7 Calculation lab | | | | |
| 8 Free plan limit | | | | |
| 9 Sign in and buy | | | | |
| 10 Custom invoice | | | | |
| 11 Validation and limits | | | | |
| 12 Payments and cancel | | | | |
| 13 Dashboard and customer totals | | | | |
| 14 Edit, duplicate, frozen details | | | | |
| 15 Currency | | | | |
| 16 PDF and sharing | | | | |
| 17 App lock, backup, restore | | | | |
| 18 Help and other screens | | | | |
| 19 Device and edge cases | | | | |
| 20 Sign out, isolation, deletion | | | | |
| 21 Plan changes and cancel | | | | |
| 22 Upgrade test and store checklist | | | | |

**Release only when every 🔴 row passes and every open item above is either fixed or accepted in writing.**

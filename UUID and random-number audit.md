# UUID and random-number audit: Metriqo

Audit date: 2026-11-24. Audit only; no code was changed. Findings were verified against the current code.

The working tree had **uncommitted changes** at the time of the audit in `src/domain/business/types.ts`, `src/data/business/SqliteBusinessRepository.ts`, `src/data/business/InMemoryBusinessRepository.ts` and four screens. They change the invoice-number format from `INV-483920-1` to `INV-01`, and both versions are covered below.

## 1. Executive summary

- **There is one true UUID**, and it is unused: the install identity `localUserId`, made with `Crypto.randomUUID()`. The schema comment says it is the ID sent to RevenueCat, but no code path sends it there. A second UUID is generated and thrown away straight after, just to derive the 6-digit `businessCode`.
- **Every database primary key** (invoice, line item, customer, item, payment, social link, backup log) and the **share slug** and **install ID** come from `generateLocalId()`. That is a base-36 millisecond timestamp plus 8 base-36 characters from `Math.random()`, about 41 bits of non-cryptographic randomness.
- **Security-sensitive randomness is done correctly.** The subscription-cache signing secret, the AES-256 backup key and the OAuth PKCE values all use native cryptographic sources.
- **Collision risk is negligible in today's architecture:** one device, one SQLite database, and restore replaces everything. The primary-key constraint would make a colliding insert fail and roll back, not corrupt data.
- **The real blockers for multi-device sync are not the ID generator.** They are the hard-coded singleton `id = 'default'` business row and the global unique index on `invoice_number`.
- **No Critical issues.**

## 2. UUID usage (complete)

| # | Where generated | Source | Used for | Notes |
|---|---|---|---|---|
| U1 | [container.ts:564](src/data/container.ts#L564) → [IdentityService.ts:28](src/data/identity/IdentityService.ts#L28) | `expo-crypto` `randomUUID()` (crypto) | `user_identity.local_user_id`, created once on first launch ([subscriptionStore.ts:191](src/state/subscriptionStore.ts#L191)) | Stored in `user_identity` (row id `'default'`, [SqliteUserIdentityRepository.ts:10](src/data/identity/SqliteUserIdentityRepository.ts#L10)). Not in backups, not sent anywhere. [schema.ts:504-515](src/data/db/schema.ts#L504-L515) says it is the only ID passed to `Purchases.logIn()`, but the store explicitly never logs a guest in ([subscriptionStore.ts:186-189](src/state/subscriptionStore.ts#L186-L189)), and `identifyUser()` is only re-called for a pending identity ([SubscriptionService.ts:868](src/data/subscription/SubscriptionService.ts#L868)). **That comment is out of date.** |
| U2 | [id.ts:23-34](src/lib/id.ts#L23-L34) `randomUuid()` | `expo-crypto`, falling back to Web Crypto. Throws if neither exists, never uses `Math.random` | Only consumer: `generateBusinessCode()` ([id.ts:73](src/lib/id.ts#L73)) | The UUID is not stored. Only the derived code is kept. |
| U3 | [id.ts:53-59](src/lib/id.ts#L53-L59) `businessCodeFromUuid` | Last 48 bits of U2, `% 900000 + 100000` | 6-digit `business.business_code`, assigned once and filled only if empty ([SqliteBusinessRepository.ts:133-149](src/data/business/SqliteBusinessRepository.ts#L133-L149), 180, 244, 302, 361, 407, 420; [InMemoryBusinessRepository.ts](src/data/business/InMemoryBusinessRepository.ts#L114) 114, 135, 159, 195, 219) | **Committed code:** part of every invoice number. **Working tree:** still assigned and backed up, but no longer in the invoice number ([SqliteBusinessRepository.ts:451](src/data/business/SqliteBusinessRepository.ts#L451)). Modulo bias (2⁴⁸ vs 900,000) is negligible. |

Test-only UUID stand-ins: [reinstall.test.ts:19-21](src/state/__tests__/reinstall.test.ts#L19-L21) (counter-based fake), [businessDataIntegrity.test.ts:33](src/data/subscription/__tests__/businessDataIntegrity.test.ts#L33) (`'local-uuid'`), and [id.test.ts](src/lib/__tests__/id.test.ts).

## 3. Random-number usage (complete)

`generateLocalId(prefix)` at [id.ts:10-14](src/lib/id.ts#L10-L14) returns `prefix + Date.now().toString(36) + Math.random().toString(36).slice(2,10)`.

| # | Location | Mechanism | Class | Purpose | Safe to keep? |
|---|---|---|---|---|---|
| R1 | [SqliteInvoiceRepository.ts:158](src/data/invoice/SqliteInvoiceRepository.ts#L158), [InMemoryInvoiceRepository.ts:97](src/data/invoice/InMemoryInvoiceRepository.ts#L97) | `generateLocalId('inv_')` | ID generation | Invoice PK | Yes, for single-device use |
| R2 | [SqliteInvoiceRepository.ts:304](src/data/invoice/SqliteInvoiceRepository.ts#L304), [InMemoryInvoiceRepository.ts:36](src/data/invoice/InMemoryInvoiceRepository.ts#L36) | `generateLocalId('line_')` | ID generation | Line-item PK. **All lines are deleted and re-inserted with new IDs on every save** ([line 238](src/data/invoice/SqliteInvoiceRepository.ts#L238)) | Yes today. Matters for sync (see M3) |
| R3 | [SqliteCustomerRepository.ts:70](src/data/customer/SqliteCustomerRepository.ts#L70), [InMemoryCustomerRepository.ts:40](src/data/customer/InMemoryCustomerRepository.ts#L40) | `'cust_'` | ID generation | Customer PK | Yes |
| R4 | [SqliteItemRepository.ts:82](src/data/item/SqliteItemRepository.ts#L82), [InMemoryItemRepository.ts:30](src/data/item/InMemoryItemRepository.ts#L30) | `'item_'` | ID generation | Item PK | Yes |
| R5 | [SqlitePaymentRepository.ts:96](src/data/payment/SqlitePaymentRepository.ts#L96), [InMemoryPaymentRepository.ts:41](src/data/payment/InMemoryPaymentRepository.ts#L41) | `'pay_'` | ID generation | Payment PK | Yes |
| R6 | [SqliteBusinessCardRepository.ts:106](src/data/businessCard/SqliteBusinessCardRepository.ts#L106) | `'soc_'` | ID generation | Social-link PK, replaced wholesale on every save (≤4 rows) | Yes |
| R7 | [SqliteBackupLogRepository.ts:57](src/data/backup/SqliteBackupLogRepository.ts#L57), [InMemoryBackupLogRepository.ts:20](src/data/backup/InMemoryBackupLogRepository.ts#L20) | `'backuplog_'` | ID generation | Backup history row, local only | Yes |
| R8 | [SqliteBackupStateRepository.ts:79](src/data/backup/SqliteBackupStateRepository.ts#L79) | `'install_'` | ID generation (backup identity) | Written to Drive `appProperties.installId` ([BackupService.ts:122-136](src/data/backup/BackupService.ts#L122-L136)). Decides which Drive backups this install may prune ([retention.ts:7-10, 33](src/domain/backup/retention.ts#L7-L10)). Never backed up or restored. | Yes. Upgrade optional (M5) |
| R9 | [SqliteBusinessRepository.ts](src/data/business/SqliteBusinessRepository.ts#L178) 178, 241, 299, 358, 410; [SqliteBusinessCardRepository.ts:73](src/data/businessCard/SqliteBusinessCardRepository.ts#L73); [InMemoryBusinessCardRepository.ts:27](src/data/businessCard/InMemoryBusinessCardRepository.ts#L27) | `generateLocalId()` (no prefix) | Random slug (potentially security-sensitive) | `business.share_slug` → `metriqo://card/<slug>` in the QR code and share link ([LocalShareLinkService.ts:23](src/data/shareLink/LocalShareLinkService.ts#L23)) | Yes today (see section 5). Must change before hosted links (H1) |
| R10 | [InMemoryBusinessRepository.ts](src/data/business/InMemoryBusinessRepository.ts#L113) 113, 134, 158, 194, 224; [InMemoryBusinessCardRepository.ts:26](src/data/businessCard/InMemoryBusinessCardRepository.ts#L26) | `'biz_'` | Test data | In-memory business ID. SQLite always uses `'default'` | Yes, but inconsistent with production (L3) |
| R11 | [FakeGoogleDriveBackupService.ts:108,145](src/data/backup/googleDrive/FakeGoogleDriveBackupService.ts#L108), [FakeCloudBackupApi.ts:64,95](src/data/cloudBackup/FakeCloudBackupApi.ts#L64) | `'drivefile_'` / `'cloudfile_'` | Test data | Fake remote file IDs. Not wired into `container.ts` | Yes |
| R12 | [ExpoBackupAssetStore.ts:52, 81](src/data/backup/files/ExpoBackupAssetStore.ts#L52) | `Date.now()` + 6 chars of `Math.random()` | File naming | Logo file name when restoring or importing a logo | Yes |
| R13 | [retryPolicy.ts:40-45](src/domain/backup/retryPolicy.ts#L40-L45), injected at [AutoBackupScheduler.ts:96, 278](src/data/backup/AutoBackupScheduler.ts#L96) | `Math.random()` | Retry jitter | ±20% backoff jitter | Yes. This is the correct tool for the job |
| R14 | [ExpoSecureStoreCacheSigner.ts:30](src/data/subscription/ExpoSecureStoreCacheSigner.ts#L30) | `Crypto.getRandomBytesAsync(32)` | Security-sensitive | 256-bit secret signing the cached subscription entitlement, kept in SecureStore | Yes. Crypto-grade |
| R15 | [ExpoBackupEncryptionService.ts:40, 52](src/data/cloudBackup/encryption/ExpoBackupEncryptionService.ts#L40) | `AESEncryptionKey.generate(AES256)`; nonce created inside `aesEncryptAsync` | Security-sensitive | Cloud-backup encryption key and IV | Yes. Native crypto |
| R16 | [expoDriveRuntime.ts:62-67](src/data/backup/googleDrive/expoDriveRuntime.ts#L62-L67) | `AuthRequest({ usePKCE: true })` | Security-sensitive | OAuth `state` and PKCE verifier, created by `expo-auth-session` | Yes |
| R17 | [id.ts:23](src/lib/id.ts#L23) → [id.ts:73](src/lib/id.ts#L73) | crypto UUID → 6 digits | Business code / invoice number | `business_code` | Yes |
| R18 | [ExpoGoogleDriveBackupService.ts:372](src/data/backup/googleDrive/ExpoGoogleDriveBackupService.ts#L372) | `metriqo-backup-${now}` (timestamp, not random) | Other | Multipart boundary for Drive uploads | Yes. Breaks only if the backup JSON contains that exact string |
| R19 | [formatting.ts:38-41](src/domain/backup/formatting.ts#L38-L41), [CloudBackupService.ts:12-14](src/data/cloudBackup/CloudBackupService.ts#L12-L14) | Timestamp only | File naming | Backup file names. Local duplicates get `-2`, `-3`… ([ExpoLocalBackupFileStore.ts:21-24](src/data/backup/files/ExpoLocalBackupFileStore.ts#L21-L24)). Drive and cloud are keyed by file ID | Yes |
| R20 | [pdfStore.ts:162, 178](src/state/pdfStore.ts#L162) → [ExpoPdfService.ts:29-33](src/data/pdf/ExpoPdfService.ts#L29-L33) | Invoice number, not random | File naming | Shared PDF is `<cache>/invoice-pdfs/<invoiceNumber>.pdf` | Yes. Regenerated on each share, so a same-named overwrite is harmless |

Not present anywhere in the codebase: `nanoid`, `uuid`, `cuid` or `ulid`, random codes for referrals or coupons (deliberately none, see [ReferEarnScreen.tsx:45-46](src/screens/referral/ReferEarnScreen.tsx#L45-L46)), and `Math.random` in tests. Invoice numbers are sequential, not random. The cloud device token comes from the server ([RestCloudBackupApi.ts:59-76](src/data/cloudBackup/RestCloudBackupApi.ts#L59-L76)) and is not generated on the client.

## 4. Where UUIDs are missing or recommended

| Entity | Current ID | UUID recommended? | Why |
|---|---|---|---|
| Invoices, customers, items, payments | `generateLocalId` | Future (sync) | Collision is not the real problem (see section 5). UUIDs are the standard format a sync backend or Postgres expects, and they stop leaking creation time in the ID. |
| Invoice line items | New `generateLocalId` on every save | Future (sync), plus **stable** IDs | A sync engine can't merge per-line changes if line IDs change on every edit. |
| **Business** | Hard-coded `'default'` ([SqliteBusinessRepository.ts:34](src/data/business/SqliteBusinessRepository.ts#L34), [SqliteBusinessCardRepository.ts:11](src/data/businessCard/SqliteBusinessCardRepository.ts#L11)) | **Yes, for sync or multi-business** | Every device's business has the same ID. Cloud sync can't tell two businesses apart. This is the most important "missing UUID". |
| Business card | Same row as the business | Inherits the above | — |
| Share slug | `generateLocalId()`, about 41 bits from `Math.random` plus a visible timestamp | **Before hosted share links** | Once a server resolves `/card/<slug>`, the slug becomes a lookup token and should be ≥128-bit cryptographic randomness. |
| Install ID | `generateLocalId('install_')` | Optional | Only scopes Drive pruning. A UUID is cleaner but changes nothing in practice. |
| User identity | Already a UUID | — | Correct. Fix the stale comment (L4). |
| Backups | Timestamp file names, Drive/cloud file IDs, content hash | No | Identity is already handled by the remote file ID plus `installId`. |
| `invoice` table | No `business_id`; `invoice_number` unique across the whole database ([schema.ts:240](src/data/db/schema.ts#L240)) | Not a UUID issue | Needs to be scoped per business for multi-business or sync, especially with the working-tree `INV-01` format, which repeats across users. |

## 5. Security and collision risk (realistic)

- **Primary-key collisions:** negligible. Two IDs collide only if they share the same millisecond *and* the same 8 base-36 characters (36⁸ ≈ 2.8 × 10¹²). The worst case is a 100-line invoice inserted in one millisecond: about 2 × 10⁻⁹. Even then, SQLite's PK constraint aborts the transaction and the user sees a save error. Nothing is silently duplicated.
- **Duplicate records:** restore is delete-all-then-insert inside one transaction ([SqliteBackupRepository.ts:85-103](src/data/backup/SqliteBackupRepository.ts#L85-L103)), so restored IDs never mix with existing ones. Backup validation accepts any ID of 1–200 characters ([validation.ts:42](src/domain/backup/validation.ts#L42)), so old and new formats can coexist.
- **Guessable share links:** no current risk. `metriqo://card/<slug>` resolves on no server, and the app has no deep-link handler for `card/`. The link just opens the app (or nothing) on the recipient's phone, and the card holds information the owner chose to share. The risk becomes real only with a hosted `RemoteShareLinkService`. Then the slug's timestamp half is predictable and `Math.random` (xorshift-style PRNG) isn't designed to be unguessable.
- **Backup identity:** an `installId` collision is negligible, and its only effect would be one install pruning another install's Drive backups. The same Drive account plus app-data folder already limits that to the same user. Side note: after a reinstall, the new `installId` never prunes the old install's backups, so they stay in Drive. That is by design, not an ID defect.
- **Non-cryptographic randomness in security paths:** none. All secrets, keys, IVs and PKCE values use native crypto. One small note: the cache signer uses `sha256(secret|payload|secret)` with a non-constant-time `===` compare rather than HMAC. That is acceptable for a local tamper check against users editing their own cache.
- **Business-code collisions:** with 900,000 possible codes, 50% collision odds arrive at about 1,100 businesses. That mattered only while the code made invoice numbers globally distinct. In the working tree it isn't part of the number, so there is no risk.

## 6. Prioritized recommendations

**Critical:** none.

**High (before production):**
- **H1, only if hosted share links ship in v1:** generate `share_slug` from `randomUuid()` or 16+ bytes from `getRandomBytesAsync`. *Impact:* existing slugs keep working because they are kept once set. To rotate them, a one-off migration regenerates them, which invalidates QR codes already printed. Backups carry the slug unchanged. No foreign keys involved. If hosted links are post-launch, this moves to Medium.
- **H2:** settle the uncommitted invoice-number change before release. Committed code produces `INV-483920-1` and the working tree produces `INV-01`. The reserve loop skips numbers already taken ([SqliteBusinessRepository.ts:397-412](src/data/business/SqliteBusinessRepository.ts#L397-L412)), so old invoices are safe. But PDF names, previews and tests depend on which format ships.

**Medium (cloud sync or multi-device):**
- **M1:** replace the singleton `'default'` business ID with a UUID per business. *Impact:* needs a migration that rewrites `business.id` and `social_link.business_id` (cascade FK), plus remapping `'default'` when restoring old backups. This is the largest change.
- **M2:** add `business_id` to `invoice` (and probably customer, item and payment), and change `invoice_number_idx` to `(business_id, invoice_number)`. *Impact:* schema migration and a backup-format bump. Old backups map to the single business.
- **M3:** make `generateLocalId` call `randomUuid()` for new rows, and keep line-item IDs stable across edits by updating in place instead of delete-and-reinsert. *Impact:* no migration needed. Existing IDs stay valid because IDs are opaque TEXT and validation allows any string, so mixed formats are fine. Prefixes can be kept (`inv_<uuid>`) or dropped. The line-item change touches the invoice save path and its tests.
- **M4:** use `localUserId` (or a server account ID) as the owner key for synced data. Today it is generated but never used.
- **M5:** switch `installId` to `randomUuid()`. No impact: existing IDs are kept because the column is fill-only.

**Low (optional cleanup):**
- **L1:** logo file names ([ExpoBackupAssetStore.ts:52, 81](src/data/backup/files/ExpoBackupAssetStore.ts#L52)) could use `randomUuid()`. This is cosmetic and nothing references the old names.
- **L2:** keep the `Math.random` retry jitter as it is.
- **L3:** make the in-memory business and card repositories use `'default'` instead of `biz_…`, so tests match production.
- **L4:** fix the stale comments: [schema.ts:504-515](src/data/db/schema.ts#L504-L515) (it says `localUserId` goes to `Purchases.logIn()`) and [id.ts:4-8](src/lib/id.ts#L4-L8).
- **L5:** once `businessCode` is out of invoice numbers, decide whether to keep it as an internal field. Removing it means a column drop and a backup-schema change. Keeping it is harmless.

## 7. File and line index

- **Generators:** [src/lib/id.ts:10-14, 23-34, 53-59, 73-75](src/lib/id.ts), [src/data/container.ts:564](src/data/container.ts#L564)
- **Crypto:** [ExpoSecureStoreCacheSigner.ts:30, 40](src/data/subscription/ExpoSecureStoreCacheSigner.ts#L30), [ExpoBackupEncryptionService.ts:40, 52](src/data/cloudBackup/encryption/ExpoBackupEncryptionService.ts#L40), [expoDriveRuntime.ts:62-67](src/data/backup/googleDrive/expoDriveRuntime.ts#L62)
- **`Math.random`:** [id.ts:11](src/lib/id.ts#L11), [ExpoBackupAssetStore.ts:52, 81](src/data/backup/files/ExpoBackupAssetStore.ts#L52), [retryPolicy.ts:40, 44](src/domain/backup/retryPolicy.ts#L40), [AutoBackupScheduler.ts:96](src/data/backup/AutoBackupScheduler.ts#L96)
- **Singleton IDs:** [SqliteBusinessRepository.ts:34](src/data/business/SqliteBusinessRepository.ts#L34), [SqliteBusinessCardRepository.ts:11](src/data/businessCard/SqliteBusinessCardRepository.ts#L11), [SqliteUserIdentityRepository.ts:10](src/data/identity/SqliteUserIdentityRepository.ts#L10), [SqliteBackupStateRepository.ts:10](src/data/backup/SqliteBackupStateRepository.ts#L10), [SqliteBackupSettingsRepository.ts:10](src/data/backup/SqliteBackupSettingsRepository.ts#L10)
- **Schema:** [schema.ts:22-23](src/data/db/schema.ts#L22) (share slug), [240](src/data/db/schema.ts#L240) (global invoice-number index), [263-264](src/data/db/schema.ts#L263) (line-item FKs), [504-518](src/data/db/schema.ts#L504) (identity)

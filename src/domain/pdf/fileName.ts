/**
 * The file name an invoice PDF is shared under: "INV-483920-12.pdf".
 *
 * `expo-print` writes to a cache file with a random name, and that name is what a
 * customer sees on a WhatsApp or email attachment. Only letters, digits, ".", "_"
 * and "-" are kept, so the name is valid on every file system and share target.
 */
export function invoicePdfFileName(invoiceNumber: string | null | undefined): string {
  const safe = (invoiceNumber ?? '')
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80);
  return `${safe || 'invoice'}.pdf`;
}

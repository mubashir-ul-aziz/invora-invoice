import type { BusinessCard } from './types';

/**
 * Plain-text summary used by the native share sheet and the WhatsApp/Email/SMS quick shares. No link: the old
 * `metriqo://card/…` link opened nothing on the receiver's phone (M-24) — the contact travels as a `.vcf` file and in
 * the QR code (a vCard) instead.
 */
export function buildShareMessage(card: BusinessCard): string {
  const lines = [card.businessName || 'Business card'];
  if (card.ownerName) lines.push(card.ownerName);
  if (card.phone) lines.push(`Phone: ${card.phone}`);
  if (card.email) lines.push(`Email: ${card.email}`);
  if (card.website) lines.push(`Website: ${card.website}`);
  if (card.address) lines.push(`Address: ${card.address}`);
  return lines.join('\n');
}

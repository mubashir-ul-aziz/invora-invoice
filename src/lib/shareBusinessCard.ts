import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

import { buildBusinessCardVCard } from '@/domain/businessCard/qrPayload';
import { buildShareMessage } from '@/domain/businessCard/shareText';
import type { BusinessCard } from '@/domain/businessCard/types';

const VCARD_MIME = 'text/x-vcard';

/** `Acme Co` → `Acme_Co.vcf` — kept to safe characters so it can't leave the cache folder. */
export function vCardFileName(card: BusinessCard): string {
  const base = (card.businessName || 'contact').trim().replace(/[^\w.-]+/g, '_').replace(/^[._]+|_+$/g, '');
  return `${base || 'contact'}.vcf`;
}

/**
 * Shares the business card as text plus a `.vcf` contact file (M-24), so the receiver can save the contact in one tap.
 * iOS: one share sheet with both. Android's share sheet can't carry text and a file together, so the file goes
 * through `expo-sharing` (the text is what the WhatsApp/Email/SMS quick shares send). Web, or no cache folder: text only.
 */
export async function shareBusinessCard(card: BusinessCard): Promise<void> {
  const message = buildShareMessage(card);
  const title = card.businessName;
  const cacheDirectory = Platform.OS === 'web' ? null : FileSystem.cacheDirectory;
  if (!cacheDirectory) {
    await Share.share({ message, title });
    return;
  }

  const uri = `${cacheDirectory}${vCardFileName(card)}`;
  await FileSystem.writeAsStringAsync(uri, buildBusinessCardVCard(card));

  if (Platform.OS === 'ios') {
    await Share.share({ message, url: uri, title });
    return;
  }
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: VCARD_MIME, UTI: 'public.vcard', dialogTitle: title });
    return;
  }
  await Share.share({ message, title });
}

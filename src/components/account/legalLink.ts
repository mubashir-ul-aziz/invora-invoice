import { Linking } from 'react-native';

/**
 * The one public web page that holds Metriqo's privacy policy, terms, account-deletion instructions, developer
 * guide and contact email (H-05). Set as `EXPO_PUBLIC_LEGAL_URL` (see `.env.example`); it must stay a literal
 * `process.env.EXPO_PUBLIC_…` read so Expo inlines it into the build.
 */
export const LEGAL_URL: string | null = normalizeLegalUrl(process.env.EXPO_PUBLIC_LEGAL_URL);

/** Shown when no legal page URL is configured yet (or it isn't a web address). */
export const LEGAL_LINK_UNAVAILABLE_MESSAGE = 'Link not available yet';

/** Shown when the device couldn't open the browser. */
export const LEGAL_LINK_FAILED_MESSAGE = {
  title: "Couldn't open the page",
  message: 'No web browser could be opened. Please try again.',
};

/** A trimmed `http(s)://` URL, or null for anything empty, missing or not a web address. */
export function normalizeLegalUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || !/^https?:\/\/\S+$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export type LegalLinkResult = 'opened' | 'unavailable' | 'failed';

/**
 * Opens the legal page in the device's web browser. Never throws: `unavailable` when no URL is configured yet,
 * `failed` when the browser couldn't be opened.
 */
export async function openLegalPage(
  url: string | null = LEGAL_URL,
  openUrl: (url: string) => Promise<unknown> = (target) => Linking.openURL(target),
): Promise<LegalLinkResult> {
  const target = normalizeLegalUrl(url);
  if (!target) {
    return 'unavailable';
  }
  try {
    await openUrl(target);
    return 'opened';
  } catch {
    return 'failed';
  }
}

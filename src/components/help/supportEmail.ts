import { Linking } from 'react-native';

/**
 * Opens the device's email app with a message to Metriqo support: the
 * `mailto:` link that Help & Support's "Email Support" button uses, shared so
 * other support requests (such as account deletion) open the email app the
 * same way. The user reviews and sends the email themselves. Metriqo never
 * sends or stores it, so an opened email app does not mean a sent request.
 */
export function buildSupportMailtoUrl(supportEmail: string, subject: string, body?: string): string {
  const query = `subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`;
  return `mailto:${supportEmail}?${query}`;
}

export type SupportEmailResult = 'opened' | 'failed';

/**
 * `openUrl` defaults to `Linking.openURL`. There's no `canOpenURL` check first:
 * Android 11+ reports `mailto:` as unopenable unless the manifest declares a
 * <queries> entry. Resolves `failed` instead of throwing when no email app opens.
 */
export async function openSupportEmail(
  email: { supportEmail: string; subject: string; body?: string },
  openUrl: (url: string) => Promise<unknown> = (url) => Linking.openURL(url),
): Promise<SupportEmailResult> {
  try {
    await openUrl(buildSupportMailtoUrl(email.supportEmail, email.subject, email.body));
    return 'opened';
  } catch {
    return 'failed';
  }
}

/** The error shown when no email app could be opened. Help & Support uses this wording. */
export const NO_EMAIL_APP_MESSAGE = {
  title: 'Unable to open email',
  message: 'No email app was found. Please set up an email app on this phone, then try again.',
};

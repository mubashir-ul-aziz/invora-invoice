/**
 * Help & Feedback. Metriqo has no backend, so feedback is written here and
 * handed to the user's own email app — nothing is stored or sent by the app.
 * The email contains only what the user typed plus the app version: never
 * customer, invoice or business data, and no device details.
 */
import Constants from 'expo-constants';

export type FeedbackCategory = 'problem' | 'feature' | 'support';

export interface FeedbackCategoryOption {
  value: FeedbackCategory;
  label: string;
  description: string;
  subject: string;
  placeholder: string;
}

export const FEEDBACK_CATEGORIES: readonly FeedbackCategoryOption[] = [
  {
    value: 'problem',
    label: 'Report a Problem',
    description: 'Something is not working right',
    subject: 'Metriqo: Problem report',
    placeholder: 'What happened? What were you trying to do?',
  },
  {
    value: 'feature',
    label: 'Suggest a Feature',
    description: 'An idea to make Metriqo better',
    subject: 'Metriqo: Feature suggestion',
    placeholder: 'What would you like Metriqo to do?',
  },
  {
    value: 'support',
    label: 'Contact Support',
    description: 'Ask us a question',
    subject: 'Metriqo: Support request',
    placeholder: 'How can we help you?',
  },
];

export const FEEDBACK_MIN_LENGTH = 10;
export const FEEDBACK_MAX_LENGTH = 2000;

/** Returns a friendly error, or null when the message is fine. */
export function validateFeedbackMessage(message: string): string | null {
  const trimmed = message.trim();
  if (!trimmed) {
    return 'Please write your message first.';
  }
  if (trimmed.length < FEEDBACK_MIN_LENGTH) {
    return 'Please write a little more so we can help.';
  }
  if (trimmed.length > FEEDBACK_MAX_LENGTH) {
    return `Please keep your message under ${FEEDBACK_MAX_LENGTH} characters.`;
  }
  return null;
}

export function buildFeedbackEmail(
  category: FeedbackCategory,
  message: string,
  appVersion: string | null | undefined,
): { subject: string; body: string } {
  const option = FEEDBACK_CATEGORIES.find((c) => c.value === category) ?? FEEDBACK_CATEGORIES[0];
  const footer = appVersion ? `\n\n---\nMetriqo app version ${appVersion}` : '';
  return { subject: option.subject, body: `${message.trim()}${footer}` };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Metriqo's support address from `METRIQO_SUPPORT_EMAIL`. Expo only exposes
 * `EXPO_PUBLIC_*` variables to app code, so app.config.js passes it through as
 * `extra.supportEmail`. There is no built-in default: unset/invalid means the
 * screen says support email isn't set up yet instead of guessing an address.
 */
export function getSupportEmail(
  value: string | undefined = Constants.expoConfig?.extra?.supportEmail,
): string | undefined {
  const trimmed = value?.trim();
  return trimmed && EMAIL_PATTERN.test(trimmed) ? trimmed : undefined;
}

import { DEFAULT_DICTATION_LANGUAGE } from './dictationConfig';

/** The device's locale tag (e.g. "en-IN"), or undefined when it can't be read. */
export function getDeviceLocale(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
}

/**
 * Dictation is always English: the device's regional English variant when
 * the device is set to English-<region> (en-IN, en-GB, en-PK…), otherwise
 * en-US. A non-English device locale never changes the language — speech is
 * transcribed as English, never translated.
 */
export function resolveDictationLanguage(deviceLocale: string | undefined): string {
  if (!deviceLocale) {
    return DEFAULT_DICTATION_LANGUAGE;
  }
  const parts = deviceLocale.replace(/_/g, '-').split('-');
  if (parts[0]?.toLowerCase() !== 'en') {
    return DEFAULT_DICTATION_LANGUAGE;
  }
  // Skip a script subtag (e.g. en-Latn-IN); a region is 2 letters or 3 digits.
  const region = parts.slice(1).find((part) => /^([A-Za-z]{2}|\d{3})$/.test(part));
  return region ? `en-${region.toUpperCase()}` : DEFAULT_DICTATION_LANGUAGE;
}

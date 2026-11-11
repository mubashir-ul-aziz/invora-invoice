import { FALLBACK_PRICES_USD } from '@/domain/subscription/plans';

/**
 * Refer & Earn — a manual MVP. There is no referral backend: the app only
 * explains the program, opens the native share sheet, and opens two
 * externally hosted forms (e.g. Google Forms). Points, verification and the
 * discount are all tracked and approved by hand outside the app, so nothing
 * here grants an entitlement, applies a discount, or stores a balance.
 */
export const REFERRAL_POINTS_PER_REFERRAL = 50;
export const REFERRAL_POINTS_FOR_REWARD = 100;
export const REFERRAL_DISCOUNT_PERCENT = 50;

/** The standard Unlimited monthly price (display only) and the price after the one-month referral discount. */
export const REFERRAL_UNLIMITED_MONTHLY_PRICE_USD = FALLBACK_PRICES_USD.unlimited.monthly;
export const REFERRAL_DISCOUNTED_PRICE_USD =
  (REFERRAL_UNLIMITED_MONTHLY_PRICE_USD * (100 - REFERRAL_DISCOUNT_PERCENT)) / 100;

/** Returns the URL only if it's a non-empty `https://` link; anything else counts as "not configured". */
export function sanitizeReferralUrl(value: string | undefined | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && /^https:\/\/\S+$/i.test(trimmed) ? trimmed : undefined;
}

export interface ReferralLinks {
  /** Metriqo's Google Play Store listing, included in the share message. */
  playStoreUrl?: string;
  /** Form where a user submits the business owner they referred. */
  referralFormUrl?: string;
  /** Form where a user with 100 approved points claims the discount. */
  rewardClaimFormUrl?: string;
}

/**
 * Reads the three links from `EXPO_PUBLIC_*` variables. These must stay
 * literal `process.env.EXPO_PUBLIC_…` member accesses so Expo inlines them at
 * bundle time. Unset/invalid = `undefined`, and the screen explains the
 * action isn't available yet instead of opening a broken link.
 */
export function getReferralLinks(): ReferralLinks {
  return {
    playStoreUrl: sanitizeReferralUrl(process.env.EXPO_PUBLIC_PLAY_STORE_URL),
    referralFormUrl: sanitizeReferralUrl(process.env.EXPO_PUBLIC_REFERRAL_FORM_URL),
    rewardClaimFormUrl: sanitizeReferralUrl(process.env.EXPO_PUBLIC_REWARD_CLAIM_FORM_URL),
  };
}

/** The text sent through the native share sheet. Omits the link line when no Play Store URL is configured. */
export function buildReferralShareMessage(playStoreUrl?: string): string {
  const intro =
    'I use Metriqo to create professional invoices, track payments and manage customers right from my phone. It works offline too.';
  return playStoreUrl ? `${intro}\n\nGet it on Google Play: ${playStoreUrl}` : `${intro}\n\nSearch "Metriqo Invoice" on Google Play.`;
}

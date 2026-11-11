import {
  buildReferralShareMessage,
  getReferralLinks,
  REFERRAL_DISCOUNTED_PRICE_USD,
  REFERRAL_UNLIMITED_MONTHLY_PRICE_USD,
  sanitizeReferralUrl,
} from '../referralConfig';

describe('referralConfig', () => {
  it('shows Unlimited monthly at $20 → $10', () => {
    expect(REFERRAL_UNLIMITED_MONTHLY_PRICE_USD).toBe(20);
    expect(REFERRAL_DISCOUNTED_PRICE_USD).toBe(10);
  });

  it('accepts only non-empty https links', () => {
    expect(sanitizeReferralUrl(' https://forms.gle/abc ')).toBe('https://forms.gle/abc');
    expect(sanitizeReferralUrl('')).toBeUndefined();
    expect(sanitizeReferralUrl(undefined)).toBeUndefined();
    expect(sanitizeReferralUrl('http://forms.gle/abc')).toBeUndefined();
    expect(sanitizeReferralUrl('javascript:alert(1)')).toBeUndefined();
  });

  it('treats unset env variables as not configured', () => {
    const saved = { ...process.env };
    delete process.env.EXPO_PUBLIC_PLAY_STORE_URL;
    process.env.EXPO_PUBLIC_REFERRAL_FORM_URL = '';
    process.env.EXPO_PUBLIC_REWARD_CLAIM_FORM_URL = 'https://forms.gle/claim';
    try {
      expect(getReferralLinks()).toEqual({
        playStoreUrl: undefined,
        referralFormUrl: undefined,
        rewardClaimFormUrl: 'https://forms.gle/claim',
      });
    } finally {
      process.env = saved;
    }
  });

  it('includes the Play Store link only when configured', () => {
    expect(buildReferralShareMessage('https://play.google.com/store/apps/details?id=x')).toContain(
      'https://play.google.com/store/apps/details?id=x',
    );
    expect(buildReferralShareMessage(undefined)).not.toContain('https://');
  });
});

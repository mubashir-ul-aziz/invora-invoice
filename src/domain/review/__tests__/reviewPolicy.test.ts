import { getPlayStoreUrls, REVIEW_PROMPT_SHARE_THRESHOLD, shouldAutoPromptReview } from '../reviewPolicy';

describe('shouldAutoPromptReview', () => {
  it('waits until several invoices were shared', () => {
    expect(shouldAutoPromptReview({ shareCount: 0, promptedAt: null })).toBe(false);
    expect(shouldAutoPromptReview({ shareCount: REVIEW_PROMPT_SHARE_THRESHOLD - 1, promptedAt: null })).toBe(false);
    expect(shouldAutoPromptReview({ shareCount: REVIEW_PROMPT_SHARE_THRESHOLD, promptedAt: null })).toBe(true);
  });

  it('never asks a second time', () => {
    expect(shouldAutoPromptReview({ shareCount: 50, promptedAt: 1 })).toBe(false);
  });
});

describe('getPlayStoreUrls', () => {
  it('builds market and web links from the Android package id', () => {
    expect(getPlayStoreUrls('com.metriqo.invoice')).toEqual({
      marketUrl: 'market://details?id=com.metriqo.invoice',
      webUrl: 'https://play.google.com/store/apps/details?id=com.metriqo.invoice',
    });
  });

  it('prefers the configured Play Store URL for the web link', () => {
    expect(getPlayStoreUrls('com.metriqo.invoice', 'https://play.google.com/store/apps/details?id=x').webUrl).toBe(
      'https://play.google.com/store/apps/details?id=x',
    );
  });

  it('returns nothing when no package id or URL is configured', () => {
    expect(getPlayStoreUrls(undefined)).toEqual({ marketUrl: null, webUrl: null });
  });
});

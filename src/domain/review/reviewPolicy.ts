/**
 * Rate Metriqo rules. The automatic prompt is asked for at most once per
 * install, only after the user has successfully shared a few invoices — never
 * during onboarding or while an invoice is being created. Every user is asked
 * the same way: there is no "do you like the app?" pre-question, so ratings
 * are never filtered by satisfaction (Google Play policy).
 */
export const REVIEW_PROMPT_SHARE_THRESHOLD = 3;

export interface ReviewPromptState {
  /** Successful invoice PDF shares/emails on this device. */
  shareCount: number;
  /** Epoch ms of the one automatic prompt, or null if it never happened. */
  promptedAt: number | null;
}

export const EMPTY_REVIEW_PROMPT_STATE: ReviewPromptState = { shareCount: 0, promptedAt: null };

export function shouldAutoPromptReview(state: ReviewPromptState): boolean {
  return state.promptedAt === null && state.shareCount >= REVIEW_PROMPT_SHARE_THRESHOLD;
}

export interface PlayStoreUrls {
  /** Opens the Play Store app directly. */
  marketUrl: string | null;
  /** Web listing — the fallback when the Play Store app can't be opened. */
  webUrl: string | null;
}

/**
 * Metriqo's Play Store listing, from project configuration: the configured
 * `EXPO_PUBLIC_PLAY_STORE_URL` when set, otherwise built from the Android
 * package id in app.json.
 */
export function getPlayStoreUrls(packageId: string | null | undefined, configuredWebUrl?: string): PlayStoreUrls {
  const id = packageId?.trim() || null;
  return {
    marketUrl: id ? `market://details?id=${id}` : null,
    webUrl: configuredWebUrl ?? (id ? `https://play.google.com/store/apps/details?id=${id}` : null),
  };
}

import { shouldAutoPromptReview, type PlayStoreUrls } from '@/domain/review/reviewPolicy';
import { openWebsite, type LinkingClient } from '@/lib/linking';

import type { ReviewRepository } from './ReviewRepository';
import type { StoreReviewClient } from './StoreReviewClient';

interface Deps {
  repository: ReviewRepository;
  storeReview: StoreReviewClient;
  storeUrls: PlayStoreUrls;
  linking: LinkingClient;
}

/**
 * "Rate Metriqo".
 *
 * - `openStoreListing()` backs the Settings row. A button always opens the
 *   Play Store listing, because Google says not to trigger the In-App Review
 *   API from a button: Play may silently skip the card (quota), which would
 *   look like a broken button.
 * - `onInvoiceShared()` runs after a successful invoice PDF share. After a
 *   few shares it requests the native In-App Review card exactly once per
 *   install; it is never called from onboarding or invoice creation.
 */
export class ReviewService {
  constructor(private readonly deps: Deps) {}

  async onInvoiceShared(): Promise<void> {
    const state = await this.deps.repository.recordShare();
    if (!shouldAutoPromptReview(state)) {
      return;
    }
    if (!(await this.deps.storeReview.isAvailable())) {
      return;
    }
    // Mark first so a crash or a repeat share can never ask twice.
    await this.deps.repository.markPrompted();
    await this.deps.storeReview.requestReview();
  }

  async openStoreListing(): Promise<boolean> {
    const { marketUrl, webUrl } = this.deps.storeUrls;
    if (marketUrl) {
      try {
        if (await this.deps.linking.canOpenURL(marketUrl)) {
          await this.deps.linking.openURL(marketUrl);
          return true;
        }
      } catch {
        // Fall through to the web listing.
      }
    }
    if (webUrl) {
      return openWebsite(webUrl, this.deps.linking);
    }
    return false;
  }
}

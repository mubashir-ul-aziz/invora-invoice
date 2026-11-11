import { EMPTY_REVIEW_PROMPT_STATE, type ReviewPromptState } from '@/domain/review/reviewPolicy';

import type { ReviewRepository } from './ReviewRepository';

/** Test double — no database. */
export class InMemoryReviewRepository implements ReviewRepository {
  state: ReviewPromptState;

  constructor(seed: Partial<ReviewPromptState> = {}) {
    this.state = { ...EMPTY_REVIEW_PROMPT_STATE, ...seed };
  }

  async getState(): Promise<ReviewPromptState> {
    return { ...this.state };
  }

  async recordShare(): Promise<ReviewPromptState> {
    this.state = { ...this.state, shareCount: this.state.shareCount + 1 };
    return { ...this.state };
  }

  async markPrompted(): Promise<void> {
    this.state = { ...this.state, promptedAt: Date.now() };
  }
}

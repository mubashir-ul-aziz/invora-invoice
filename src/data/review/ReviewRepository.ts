import type { ReviewPromptState } from '@/domain/review/reviewPolicy';

/** Rate Metriqo bookkeeping, on the device-only `app_settings` row (never backed up). */
export interface ReviewRepository {
  getState(): Promise<ReviewPromptState>;
  /** Adds one successful invoice share and returns the updated state. */
  recordShare(): Promise<ReviewPromptState>;
  markPrompted(): Promise<void>;
}

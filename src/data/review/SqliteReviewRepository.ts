import { eq, sql } from 'drizzle-orm';

import { EMPTY_REVIEW_PROMPT_STATE, type ReviewPromptState } from '@/domain/review/reviewPolicy';

import { getDatabase, getDrizzle } from '../db/client';
import { appSettings } from '../db/schema';
import type { ReviewRepository } from './ReviewRepository';

/** Same singleton row every other `app_settings` repository uses. */
const APP_SETTINGS_ID = 'default';

export class SqliteReviewRepository implements ReviewRepository {
  async getState(): Promise<ReviewPromptState> {
    await getDatabase();
    const rows = await getDrizzle()
      .select({ shareCount: appSettings.reviewShareCount, promptedAt: appSettings.reviewPromptedAt })
      .from(appSettings)
      .where(eq(appSettings.id, APP_SETTINGS_ID));
    return rows[0] ? { shareCount: rows[0].shareCount, promptedAt: rows[0].promptedAt } : EMPTY_REVIEW_PROMPT_STATE;
  }

  async recordShare(): Promise<ReviewPromptState> {
    await getDatabase();
    const now = Date.now();
    await getDrizzle()
      .insert(appSettings)
      .values({ id: APP_SETTINGS_ID, reviewShareCount: 1, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({
        target: appSettings.id,
        set: { reviewShareCount: sql`${appSettings.reviewShareCount} + 1`, updatedAt: now },
      });
    return this.getState();
  }

  async markPrompted(): Promise<void> {
    await getDatabase();
    const now = Date.now();
    await getDrizzle()
      .insert(appSettings)
      .values({ id: APP_SETTINGS_ID, reviewPromptedAt: now, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.id, set: { reviewPromptedAt: now, updatedAt: now } });
  }
}

import { eq } from 'drizzle-orm';

import { getDatabase, getDrizzle } from '../db/client';
import { appSettings, business, customer, invoice, item } from '../db/schema';
import type { OnboardingRepository } from './OnboardingRepository';

/** Same singleton row every other `app_settings` repository uses. */
const APP_SETTINGS_ID = 'default';

export class SqliteOnboardingRepository implements OnboardingRepository {
  async isCompleted(): Promise<boolean> {
    await getDatabase();
    const db = getDrizzle();
    const rows = await db
      .select({ completedAt: appSettings.onboardingCompletedAt })
      .from(appSettings)
      .where(eq(appSettings.id, APP_SETTINGS_ID));
    if (rows[0]?.completedAt != null) {
      return true;
    }
    // An existing user updating from a version without onboarding already
    // has data — mark them done so they never see the tour.
    if (await this.hasExistingData()) {
      await this.markCompleted();
      return true;
    }
    return false;
  }

  async markCompleted(): Promise<void> {
    await getDatabase();
    const now = Date.now();
    await getDrizzle()
      .insert(appSettings)
      .values({ id: APP_SETTINGS_ID, onboardingCompletedAt: now, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.id, set: { onboardingCompletedAt: now, updatedAt: now } });
  }

  private async hasExistingData(): Promise<boolean> {
    const db = getDrizzle();
    for (const table of [business, customer, invoice, item]) {
      const rows = await db.select({ id: table.id }).from(table).limit(1);
      if (rows.length > 0) {
        return true;
      }
    }
    return false;
  }
}

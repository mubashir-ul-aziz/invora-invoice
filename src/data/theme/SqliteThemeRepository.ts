import { eq } from 'drizzle-orm';

import { isThemePreference, type ThemePreference } from '@/domain/theme/types';

import { getDatabase, getDrizzle } from '../db/client';
import { appSettings } from '../db/schema';
import type { ThemeRepository } from './ThemeRepository';

/** Same singleton row every other `app_settings` repository uses. */
const APP_SETTINGS_ID = 'default';

export class SqliteThemeRepository implements ThemeRepository {
  async getPreference(): Promise<ThemePreference | null> {
    await getDatabase();
    const rows = await getDrizzle()
      .select({ themePreference: appSettings.themePreference })
      .from(appSettings)
      .where(eq(appSettings.id, APP_SETTINGS_ID));
    const value = rows[0]?.themePreference;
    return isThemePreference(value) ? value : null;
  }

  async savePreference(preference: ThemePreference): Promise<void> {
    await getDatabase();
    const now = Date.now();
    await getDrizzle()
      .insert(appSettings)
      .values({ id: APP_SETTINGS_ID, themePreference: preference, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: appSettings.id, set: { themePreference: preference, updatedAt: now } });
  }
}

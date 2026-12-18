import { eq } from 'drizzle-orm';

import { getDatabase, getDrizzle } from '../db/client';
import { appPin } from '../db/schema';
import type { AppPinRecord, AppPinRepository } from './AppPinRepository';

/** Same singleton-per-device row convention `app_settings` uses. */
const APP_PIN_ID = 'default';

export class SqliteAppPinRepository implements AppPinRepository {
  async get(): Promise<AppPinRecord | null> {
    await getDatabase();
    const rows = await getDrizzle().select().from(appPin).where(eq(appPin.id, APP_PIN_ID));
    const row = rows[0];
    return row
      ? { pinHash: row.pinHash, pinSalt: row.pinSalt, failedAttempts: row.failedAttempts, lockedUntil: row.lockedUntil }
      : null;
  }

  async save({ pinHash, pinSalt }: { pinHash: string; pinSalt: string }): Promise<void> {
    await getDatabase();
    const now = Date.now();
    const values = { pinHash, pinSalt, failedAttempts: 0, lockedUntil: null, updatedAt: now };
    await getDrizzle()
      .insert(appPin)
      .values({ id: APP_PIN_ID, createdAt: now, ...values })
      .onConflictDoUpdate({ target: appPin.id, set: values });
  }

  async recordAttempts(failedAttempts: number, lockedUntil: number | null): Promise<void> {
    await getDatabase();
    await getDrizzle()
      .update(appPin)
      .set({ failedAttempts, lockedUntil, updatedAt: Date.now() })
      .where(eq(appPin.id, APP_PIN_ID));
  }

  async delete(): Promise<void> {
    await getDatabase();
    await getDrizzle().delete(appPin).where(eq(appPin.id, APP_PIN_ID));
  }
}

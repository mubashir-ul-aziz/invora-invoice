import type { AppPinRecord, AppPinRepository } from './AppPinRepository';

/** Database-free double for Jest, same role as `InMemorySecurityRepository`. */
export class InMemoryAppPinRepository implements AppPinRepository {
  private row: AppPinRecord | null = null;

  async get(): Promise<AppPinRecord | null> {
    return this.row;
  }

  async save(pin: { pinHash: string; pinSalt: string }): Promise<void> {
    this.row = { ...pin, failedAttempts: 0, lockedUntil: null };
  }

  async recordAttempts(failedAttempts: number, lockedUntil: number | null): Promise<void> {
    if (this.row) {
      this.row = { ...this.row, failedAttempts, lockedUntil };
    }
  }

  async delete(): Promise<void> {
    this.row = null;
  }
}

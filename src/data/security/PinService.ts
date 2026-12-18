import { isValidPin, pinWaitMs, remainingPinWaitMs, type PinCheckResult } from '@/domain/security/pin';

import type { AppPinRepository } from './AppPinRepository';

export interface PinHasher {
  createSalt(): string;
  hash(input: string): Promise<string>;
}

/**
 * Sets and checks the Metriqo PIN. The salted hash keeps the PIN itself out of
 * the database; what actually stops guessing is the growing wait after wrong
 * PINs (a 4-digit code is too short for any hash to protect on its own).
 */
export class PinService {
  constructor(
    private readonly repository: AppPinRepository,
    private readonly hasher: PinHasher,
    private readonly now: () => number = Date.now,
  ) {}

  async hasPin(): Promise<boolean> {
    return (await this.repository.get()) !== null;
  }

  async setPin(pin: string): Promise<void> {
    if (!isValidPin(pin)) {
      throw new Error('The PIN must be 4 digits.');
    }
    const pinSalt = this.hasher.createSalt();
    await this.repository.save({ pinSalt, pinHash: await this.hasher.hash(`${pinSalt}:${pin}`) });
  }

  removePin(): Promise<void> {
    return this.repository.delete();
  }

  async getWaitMs(): Promise<number> {
    return remainingPinWaitMs((await this.repository.get())?.lockedUntil ?? null, this.now());
  }

  async verify(pin: string): Promise<PinCheckResult> {
    const saved = await this.repository.get();
    if (!saved) {
      throw new Error('No PIN is set.');
    }
    const waiting = remainingPinWaitMs(saved.lockedUntil, this.now());
    if (waiting > 0) {
      return { status: 'waiting', waitMs: waiting };
    }
    if ((await this.hasher.hash(`${saved.pinSalt}:${pin}`)) === saved.pinHash) {
      if (saved.failedAttempts > 0) {
        await this.repository.recordAttempts(0, null);
      }
      return { status: 'ok' };
    }
    const failedAttempts = saved.failedAttempts + 1;
    const waitMs = pinWaitMs(failedAttempts);
    await this.repository.recordAttempts(failedAttempts, waitMs > 0 ? this.now() + waitMs : null);
    return { status: 'wrong', waitMs };
  }
}

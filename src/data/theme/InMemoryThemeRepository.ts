import type { ThemePreference } from '@/domain/theme/types';

import type { ThemeRepository } from './ThemeRepository';

/** Test double — no database. */
export class InMemoryThemeRepository implements ThemeRepository {
  constructor(public preference: ThemePreference | null = null) {}

  async getPreference(): Promise<ThemePreference | null> {
    return this.preference;
  }

  async savePreference(preference: ThemePreference): Promise<void> {
    this.preference = preference;
  }
}

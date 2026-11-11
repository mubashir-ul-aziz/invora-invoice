import type { OnboardingRepository } from './OnboardingRepository';

/** Test double — no database. `hasExistingData` mimics an install updated from a version without onboarding. */
export class InMemoryOnboardingRepository implements OnboardingRepository {
  completed: boolean;

  constructor(options: { completed?: boolean; hasExistingData?: boolean } = {}) {
    this.completed = !!options.completed || !!options.hasExistingData;
  }

  async isCompleted(): Promise<boolean> {
    return this.completed;
  }

  async markCompleted(): Promise<void> {
    this.completed = true;
  }
}

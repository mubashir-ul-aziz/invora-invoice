import { create } from 'zustand';

import { getOnboardingRepository } from '@/data/container';
import type { OnboardingRepository } from '@/data/onboarding/OnboardingRepository';

export type OnboardingStatus = 'checking' | 'pending' | 'completed';

interface OnboardingState {
  status: OnboardingStatus;
  load: () => Promise<void>;
  /** Finishes (or skips) the first-run tour. The app opens even if saving fails — it just shows again next launch. */
  complete: () => Promise<void>;
}

export function createOnboardingStore(repository?: OnboardingRepository) {
  const repo = () => repository ?? getOnboardingRepository();
  return create<OnboardingState>((set) => ({
    status: 'checking',

    load: async () => {
      try {
        set({ status: (await repo().isCompleted()) ? 'completed' : 'pending' });
      } catch {
        // Never block the app behind the welcome tour.
        set({ status: 'completed' });
      }
    },

    complete: async () => {
      set({ status: 'completed' });
      try {
        await repo().markCompleted();
      } catch {
        // Ignored: worst case the tour shows once more next launch.
      }
    },
  }));
}

export const useOnboardingStore = createOnboardingStore();

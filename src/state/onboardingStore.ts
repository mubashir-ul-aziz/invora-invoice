import { create } from 'zustand';

import { getOnboardingRepository } from '@/data/container';
import type { OnboardingRepository } from '@/data/onboarding/OnboardingRepository';

export type OnboardingStatus = 'checking' | 'pending' | 'completed';

interface OnboardingState {
  status: OnboardingStatus;
  load: () => Promise<void>;
  /** Finishes (or skips) the first-run tour. The app opens even if saving fails — it just shows again next launch. */
  complete: () => Promise<void>;
  /** Set by the tour's "See example invoices". The tour runs before any screen exists, so the Dashboard opens them. */
  examplesRequested: boolean;
  completeAndOpenExamples: () => Promise<void>;
  clearExamplesRequest: () => void;
}

export function createOnboardingStore(repository?: OnboardingRepository) {
  const repo = () => repository ?? getOnboardingRepository();
  return create<OnboardingState>((set, get) => ({
    status: 'checking',
    examplesRequested: false,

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

    completeAndOpenExamples: async () => {
      set({ examplesRequested: true });
      await get().complete();
    },

    clearExamplesRequest: () => set({ examplesRequested: false }),
  }));
}

export const useOnboardingStore = createOnboardingStore();

import { InMemoryOnboardingRepository } from '@/data/onboarding/InMemoryOnboardingRepository';
import type { OnboardingRepository } from '@/data/onboarding/OnboardingRepository';

import { createOnboardingStore } from '../onboardingStore';

describe('onboardingStore', () => {
  it('is pending for a new install and completed after complete()', async () => {
    const repo = new InMemoryOnboardingRepository();
    const store = createOnboardingStore(repo);
    expect(store.getState().status).toBe('checking');
    await store.getState().load();
    expect(store.getState().status).toBe('pending');
    await store.getState().complete();
    expect(store.getState().status).toBe('completed');
    expect(repo.completed).toBe(true);
  });

  it('skips the tour for existing users', async () => {
    const store = createOnboardingStore(new InMemoryOnboardingRepository({ hasExistingData: true }));
    await store.getState().load();
    expect(store.getState().status).toBe('completed');
  });

  it('never blocks the app when storage fails', async () => {
    const broken: OnboardingRepository = {
      isCompleted: () => Promise.reject(new Error('db')),
      markCompleted: () => Promise.reject(new Error('db')),
    };
    const store = createOnboardingStore(broken);
    await store.getState().load();
    expect(store.getState().status).toBe('completed');
    await expect(store.getState().complete()).resolves.toBeUndefined();
  });
});

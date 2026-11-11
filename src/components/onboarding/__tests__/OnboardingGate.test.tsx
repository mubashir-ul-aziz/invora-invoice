import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';

import { InMemoryOnboardingRepository } from '@/data/onboarding/InMemoryOnboardingRepository';
import { useOnboardingStore } from '@/state/onboardingStore';

const mockRepo = new InMemoryOnboardingRepository();
jest.mock('@/data/container', () => ({
  ...jest.requireActual('@/data/container'),
  getOnboardingRepository: () => mockRepo,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { OnboardingGate } from '../OnboardingGate';

function renderGate() {
  return render(
    <OnboardingGate>
      <Text>App content</Text>
    </OnboardingGate>,
  );
}

describe('OnboardingGate', () => {
  beforeEach(() => {
    useOnboardingStore.setState({ status: 'checking' });
  });

  it('shows the tour on first launch, then the app after Get Started, and remembers it', async () => {
    mockRepo.completed = false;
    const view = await renderGate();
    await waitFor(() => expect(view.getByTestId('onboarding-tour')).toBeTruthy());
    expect(view.queryByText('App content')).toBeNull();

    await fireEvent.press(view.getByTestId('onboarding-next'));
    await fireEvent.press(view.getByTestId('onboarding-next'));
    await fireEvent.press(view.getByTestId('onboarding-get-started'));

    await waitFor(() => expect(view.getByText('App content')).toBeTruthy());
    expect(mockRepo.completed).toBe(true);
  });

  it('goes straight to the app for an existing user', async () => {
    mockRepo.completed = true;
    const view = await renderGate();
    await waitFor(() => expect(view.getByText('App content')).toBeTruthy());
    expect(view.queryByTestId('onboarding-tour')).toBeNull();
  });
});

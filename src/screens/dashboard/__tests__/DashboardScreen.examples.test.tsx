import { act, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import { InMemoryOnboardingRepository } from '@/data/onboarding/InMemoryOnboardingRepository';
import { useOnboardingStore } from '@/state/onboardingStore';

const mockOnboarding = new InMemoryOnboardingRepository();
jest.mock('@/data/container', () => ({
  ...jest.requireActual('@/data/container'),
  getOnboardingRepository: () => mockOnboarding,
}));

import { DashboardScreen } from '../DashboardScreen';

const navigation = { navigate: jest.fn(), addListener: jest.fn(() => jest.fn()) };

describe('Dashboard after the welcome tour', () => {
  it('opens the example invoices once when the tour asked for them', async () => {
    await act(() => useOnboardingStore.getState().completeAndOpenExamples());
    expect(useOnboardingStore.getState().status).toBe('completed');
    expect(await mockOnboarding.isCompleted()).toBe(true);

    const view = await render(<DashboardScreen navigation={navigation as never} route={{} as never} />);
    await waitFor(() => expect(navigation.navigate).toHaveBeenCalledWith('ExampleInvoices'));
    expect(useOnboardingStore.getState().examplesRequested).toBe(false);

    await view.rerender(<DashboardScreen navigation={navigation as never} route={{} as never} />);
    expect(navigation.navigate).toHaveBeenCalledTimes(1);
  });
});

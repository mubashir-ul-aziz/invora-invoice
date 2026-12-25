import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { OnboardingTour } from '../OnboardingTour';

describe('OnboardingTour', () => {
  it('walks through the three screens with Next, then finishes with Get Started', async () => {
    const onDone = jest.fn();
    const view = await render(<OnboardingTour onDone={onDone} />);

    expect(view.getByText('Welcome to Metriqo')).toBeTruthy();
    expect(view.getByText('1 of 3')).toBeTruthy();
    await fireEvent.press(view.getByTestId('onboarding-next'));
    expect(view.getByText('Create Your First Invoice')).toBeTruthy();
    await fireEvent.press(view.getByTestId('onboarding-next'));
    expect(view.getByText('Share & Manage')).toBeTruthy();

    // The last screen has no Skip and no Next — only Get Started.
    expect(view.queryByTestId('onboarding-skip')).toBeNull();
    expect(view.queryByTestId('onboarding-next')).toBeNull();
    await fireEvent.press(view.getByTestId('onboarding-get-started'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('can be skipped from the first screen', async () => {
    const onDone = jest.fn();
    const view = await render(<OnboardingTour onDone={onDone} />);
    await fireEvent.press(view.getByTestId('onboarding-skip'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('offers the example invoices on the last screen only', async () => {
    const onSeeExamples = jest.fn();
    const view = await render(<OnboardingTour onDone={jest.fn()} onSeeExamples={onSeeExamples} />);
    expect(view.queryByTestId('onboarding-see-examples')).toBeNull();
    await fireEvent.press(view.getByTestId('onboarding-next'));
    await fireEvent.press(view.getByTestId('onboarding-next'));
    await fireEvent.press(view.getByTestId('onboarding-see-examples'));
    expect(onSeeExamples).toHaveBeenCalledTimes(1);
  });
});

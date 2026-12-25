import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { HowToUseScreen } from '../HowToUseScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function renderScreen() {
  return render(<HowToUseScreen navigation={navigation as never} route={{} as never} />);
}

describe('HowToUseScreen', () => {
  it('shows the four first-invoice steps', async () => {
    const view = await renderScreen();
    expect(view.getByText('Add a customer')).toBeTruthy();
    expect(view.getByText('Add invoice items')).toBeTruthy();
    expect(view.getByText('Save the invoice')).toBeTruthy();
    expect(view.getByText('Share the PDF')).toBeTruthy();
  });

  it('replays the welcome tour and returns to the guide when it finishes', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('how-to-use-replay-tour'));
    expect(view.getByText('Welcome to Metriqo')).toBeTruthy();
    await fireEvent.press(view.getByTestId('onboarding-skip'));
    expect(view.getByTestId('how-to-use-screen')).toBeTruthy();
  });

  it('closes with Done', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('how-to-use-done'));
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('opens the example invoices', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('how-to-use-examples'));
    expect(navigation.navigate).toHaveBeenCalledWith('ExampleInvoices');
  });
});

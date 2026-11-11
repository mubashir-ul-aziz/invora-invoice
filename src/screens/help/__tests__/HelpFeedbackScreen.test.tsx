import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';

import type { FeedbackEmailClient } from '@/data/feedback/FeedbackEmailClient';
import { toast } from '@/state/toastStore';

import { HelpFeedbackScreen } from '../HelpFeedbackScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

function fakeClient(available = true) {
  const client: FeedbackEmailClient & { sent: { to: string; subject: string; body: string }[] } = {
    sent: [],
    isAvailable: jest.fn(async () => available),
    compose: jest.fn(async (email) => {
      client.sent.push(email);
    }),
  };
  return client;
}

function renderScreen(props: { supportEmail?: string; emailClient?: FeedbackEmailClient } = {}) {
  return render(
    <HelpFeedbackScreen
      navigation={navigation as never}
      route={{} as never}
      supportEmail={'supportEmail' in props ? props.supportEmail : 'help@example.com'}
      emailClient={props.emailClient ?? fakeClient()}
    />,
  );
}

describe('HelpFeedbackScreen', () => {
  beforeEach(() => jest.restoreAllMocks());

  it('shows the three options and explains feedback goes through the email app', async () => {
    const view = await renderScreen();
    expect(view.getByText('Report a Problem')).toBeTruthy();
    expect(view.getByText('Suggest a Feature')).toBeTruthy();
    expect(view.getByText('Contact Support')).toBeTruthy();
    expect(view.getByTestId('help-feedback-notice')).toBeTruthy();
    expect(view.getByText(/opens your email app/i)).toBeTruthy();
  });

  it('validates the message before opening email', async () => {
    const client = fakeClient();
    const view = await renderScreen({ emailClient: client });
    await fireEvent.press(view.getByTestId('help-feedback-send'));
    expect(view.getByTestId('help-feedback-message-error')).toBeTruthy();
    expect(client.compose).not.toHaveBeenCalled();
  });

  it('opens the email app with the chosen subject and only the typed message', async () => {
    const client = fakeClient();
    const view = await renderScreen({ emailClient: client });
    await fireEvent.press(view.getByTestId('help-feedback-option-feature'));
    await fireEvent.changeText(view.getByTestId('help-feedback-message'), 'Please add payment reminders.');
    await fireEvent.press(view.getByTestId('help-feedback-send'));

    await waitFor(() => expect(client.sent).toHaveLength(1));
    expect(client.sent[0].to).toBe('help@example.com');
    expect(client.sent[0].subject).toBe('Metriqo: Feature suggestion');
    expect(client.sent[0].body.startsWith('Please add payment reminders.')).toBe(true);
  });

  it('shows a friendly error when no email app is available', async () => {
    const client = fakeClient(false);
    const error = jest.spyOn(toast, 'error');
    const view = await renderScreen({ emailClient: client });
    await fireEvent.changeText(view.getByTestId('help-feedback-message'), 'The app closes when I save.');
    await fireEvent.press(view.getByTestId('help-feedback-send'));

    await waitFor(() => expect(error).toHaveBeenCalledWith(expect.objectContaining({ title: 'No email app' })));
    expect(client.compose).not.toHaveBeenCalled();
  });

  it('does not guess a support address when none is configured', async () => {
    const client = fakeClient();
    const view = await renderScreen({ supportEmail: undefined, emailClient: client });
    expect(view.getByTestId('help-feedback-not-configured')).toBeTruthy();
    await fireEvent.changeText(view.getByTestId('help-feedback-message'), 'The app closes when I save.');
    await fireEvent.press(view.getByTestId('help-feedback-send'));
    expect(client.compose).not.toHaveBeenCalled();
  });
});

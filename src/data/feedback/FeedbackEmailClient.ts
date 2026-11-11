import * as MailComposer from 'expo-mail-composer';

/**
 * Opens the user's email app with a prefilled message — the same
 * `expo-mail-composer` capability used to email invoice PDFs. The user
 * reviews and sends it themselves; Metriqo never sends or stores it.
 */
export interface FeedbackEmailClient {
  isAvailable(): Promise<boolean>;
  compose(email: { to: string; subject: string; body: string }): Promise<void>;
}

export const expoFeedbackEmailClient: FeedbackEmailClient = {
  isAvailable: () => MailComposer.isAvailableAsync(),
  compose: async ({ to, subject, body }) => {
    await MailComposer.composeAsync({ recipients: [to], subject, body });
  },
};

import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { HelpSupportModal } from '../HelpSupportModal';

function setup(supportEmail?: string) {
  const onClose = jest.fn();
  const openUrl = jest.fn().mockResolvedValue(undefined);
  return {
    onClose,
    openUrl,
    renderModal: () =>
      render(<HelpSupportModal visible onClose={onClose} supportEmail={supportEmail} openUrl={openUrl} />),
  };
}

describe('HelpSupportModal', () => {
  it('shows the heading and message', async () => {
    const view = await setup('help@example.com').renderModal();
    expect(view.getByText('Help & Support')).toBeTruthy();
    expect(view.getByText(/Need help with Metriqo\?/)).toBeTruthy();
  });

  it('opens a mailto: link to the support address', async () => {
    const s = setup('help@example.com');
    const view = await s.renderModal();
    await fireEvent.press(view.getByTestId('help-support-modal-email-button'));
    expect(s.openUrl).toHaveBeenCalledWith(expect.stringMatching(/^mailto:help@example\.com\?subject=/));
  });

  it('still opens the email app when no support email is configured', async () => {
    const s = setup('');
    const view = await s.renderModal();
    await fireEvent.press(view.getByTestId('help-support-modal-email-button'));
    expect(s.openUrl).toHaveBeenCalledWith(expect.stringMatching(/^mailto:\?subject=/));
  });

  it('closes from the X button and the backdrop', async () => {
    const s = setup('help@example.com');
    const view = await s.renderModal();
    await fireEvent.press(view.getByTestId('help-support-modal-close'));
    // The backdrop is hidden from screen readers (the card is `accessibilityViewIsModal`); they use the X button.
    await fireEvent.press(view.getByTestId('help-support-modal-backdrop', { includeHiddenElements: true }));
    expect(s.onClose).toHaveBeenCalledTimes(2);
  });
});

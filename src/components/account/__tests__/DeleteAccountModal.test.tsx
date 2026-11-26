import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';

import { toast } from '@/state/toastStore';

import { DeleteAccountModal } from '../DeleteAccountModal';

async function setup(overrides: Partial<React.ComponentProps<typeof DeleteAccountModal>> = {}) {
  const props = {
    visible: true,
    onClose: jest.fn(),
    accountEmail: 'owner@example.com' as string | null,
    planLabel: 'Pro plan' as string | null,
    getAccountReference: jest.fn().mockResolvedValue('rc-ref-123'),
    supportEmail: 'help@example.com',
    openUrl: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  const view = await render(<DeleteAccountModal {...props} />);
  return { ...props, view };
}

/** Decodes the `mailto:` URL the email app was asked to open. */
function openedEmail(openUrl: unknown) {
  const url = new URL((openUrl as jest.Mock).mock.calls[0][0]);
  return { to: url.pathname, subject: url.searchParams.get('subject'), body: url.searchParams.get('body') ?? '' };
}

describe('DeleteAccountModal', () => {
  beforeEach(() => {
    jest.spyOn(toast, 'show').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('explains support handling, subscriptions, local data, Drive backups and that deletion is not immediate', async () => {
    const { view } = await setup();

    expect(view.getByText(/handled by the Metriqo support team/)).toBeTruthy();
    expect(view.getByText(/active subscription.*cancel the renewal/)).toBeTruthy();
    expect(view.getByText(/stored on this phone are not deleted/)).toBeTruthy();
    expect(view.getByText(/Google Drive backups are not deleted/)).toBeTruthy();
    expect(view.getByText(/not deleted until support confirms/)).toBeTruthy();
    expect(view.getByTestId('delete-account-request')).toBeTruthy();
  });

  it('Cancel closes without opening email or showing anything', async () => {
    const { view, onClose, openUrl, getAccountReference } = await setup();

    fireEvent.press(view.getByTestId('delete-account-cancel'));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(openUrl).not.toHaveBeenCalled();
    expect(getAccountReference).not.toHaveBeenCalled();
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('Request Account Deletion opens the email app to the support address with the prefilled request', async () => {
    const { view, openUrl, onClose } = await setup();

    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-request'));
    });

    const email = openedEmail(openUrl);
    expect(email.to).toBe('help@example.com');
    expect(email.subject).toBe('Metriqo Account Deletion Request');
    expect(email.body).toContain('Account deletion request');
    expect(email.body).toContain('Google account: owner@example.com');
    expect(email.body).toContain('Account reference: rc-ref-123');
    expect(email.body).toContain('cancel the renewal');
    expect(email.body).toContain('does not delete the invoices and business data stored on my phone');
    expect(onClose).toHaveBeenCalledTimes(1);
    // Never claims the account was deleted: only that the email still has to be sent.
    expect(toast.show).toHaveBeenCalledWith(
      'info',
      expect.objectContaining({ message: expect.stringMatching(/not deleted until Metriqo support confirms/) }),
    );
    expect(JSON.stringify((toast.show as jest.Mock).mock.calls)).not.toMatch(/account (has been|was) deleted/i);
  });

  it('a Free user who is not signed in can request deletion too', async () => {
    const { view, openUrl } = await setup({ accountEmail: null, planLabel: 'Free plan', getAccountReference: jest.fn().mockResolvedValue(null) });

    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-request'));
    });

    const email = openedEmail(openUrl);
    expect(email.subject).toBe('Metriqo Account Deletion Request');
    expect(email.body).toContain('Google account: Not signed in on this device');
    expect(email.body).toContain('Plan shown in the app: Free plan');
  });

  it('when no email app opens: shows an error with the support address to write to, and stays open', async () => {
    const { view, onClose } = await setup({ openUrl: jest.fn().mockRejectedValue(new Error('No activity')) });

    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-request'));
    });

    expect(toast.show).toHaveBeenCalledWith(
      'error',
      expect.objectContaining({
        title: 'Unable to open email',
        message: expect.stringContaining('help@example.com'),
      }),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(view.getByTestId('delete-account-support-email')).toBeTruthy();
  });

  it('without a configured support address: explains it and opens nothing (a request with no recipient goes nowhere)', async () => {
    const { view, openUrl } = await setup({ supportEmail: '' });

    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-request'));
    });

    expect(openUrl).not.toHaveBeenCalled();
    expect(toast.show).toHaveBeenCalledWith('error', expect.objectContaining({ title: 'Support email unavailable' }));
  });

  it('still opens the email when the account reference cannot be read', async () => {
    const { view, openUrl } = await setup({ getAccountReference: jest.fn().mockRejectedValue(new Error('x')) });

    await act(async () => {
      fireEvent.press(view.getByTestId('delete-account-request'));
    });

    expect(openedEmail(openUrl).body).not.toContain('Account reference');
  });
});

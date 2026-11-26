import { ACCOUNT_DELETION_SUBJECT, buildAccountDeletionEmail } from '../accountDeletion';

describe('account deletion email', () => {
  it('uses the agreed subject and includes the account, plan, reference and the required statements', () => {
    const { subject, body } = buildAccountDeletionEmail({
      accountEmail: 'owner@example.com',
      planLabel: 'Pro plan',
      accountReference: 'abc123',
      appVersion: '1.4.0',
    });

    expect(subject).toBe('Metriqo Account Deletion Request');
    expect(subject).toBe(ACCOUNT_DELETION_SUBJECT);
    expect(body).toContain('Account deletion request');
    expect(body).toContain('please delete my Metriqo account');
    expect(body).toContain('Google account: owner@example.com');
    expect(body).toContain('Plan shown in the app: Pro plan');
    expect(body).toContain('Account reference: abc123');
    expect(body).toContain('App version: 1.4.0');
    expect(body).toMatch(/active subscription, please review it and cancel the renewal/);
    expect(body).toMatch(/does not delete the invoices and business data stored on my phone/);
    expect(body).toMatch(/not deleted until Metriqo support confirms/);
  });

  it('works for a Free user who is not signed in, without inventing details', () => {
    const { body } = buildAccountDeletionEmail({ accountEmail: null, planLabel: 'Free plan', accountReference: null, appVersion: null });

    expect(body).toContain('Google account: Not signed in on this device');
    expect(body).toContain('Plan shown in the app: Free plan');
    expect(body).not.toContain('Account reference');
    expect(body).not.toContain('App version');
  });
});

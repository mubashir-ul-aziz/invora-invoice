/**
 * Account deletion is a manual, support-handled process: the app only drafts
 * an email to Metriqo support. It never deletes the account, cancels or
 * changes a subscription, or deletes business data or backups itself.
 *
 * 1. The user taps Delete Account and reads what the request does.
 * 2. Request Account Deletion opens their email app with this message.
 * 3. They send it. Support reviews the request and any active subscription
 *    (renewal is cancelled through Google Play / RevenueCat where needed),
 *    then deletes the account and confirms by email.
 */
export const ACCOUNT_DELETION_SUBJECT = 'Metriqo Account Deletion Request';

export interface AccountDeletionEmailInput {
  /** Signed-in Google account email, when there is one. */
  accountEmail: string | null;
  /** The plan the app shows right now (for example "Free" or "Pro"). Informational only. */
  planLabel: string | null;
  /** The account's RevenueCat App User ID, so support can find the subscription. Never a token. */
  accountReference: string | null;
  appVersion: string | null | undefined;
}

export function buildAccountDeletionEmail(input: AccountDeletionEmailInput): { subject: string; body: string } {
  const lines = [
    'Hello Metriqo Support,',
    '',
    'Account deletion request: please delete my Metriqo account.',
    '',
    `Google account: ${input.accountEmail ?? 'Not signed in on this device'}`,
  ];
  if (input.planLabel) {
    lines.push(`Plan shown in the app: ${input.planLabel}`);
  }
  if (input.accountReference) {
    lines.push(`Account reference: ${input.accountReference}`);
  }
  if (input.appVersion) {
    lines.push(`App version: ${input.appVersion}`);
  }
  lines.push(
    '',
    'If I have an active subscription, please review it and cancel the renewal before deleting my account.',
    '',
    'I understand that this request does not delete the invoices and business data stored on my phone or my ' +
      'Google Drive backups. Those are handled separately, and I can delete them myself.',
    '',
    'I understand my account is not deleted until Metriqo support confirms it.',
  );
  return { subject: ACCOUNT_DELETION_SUBJECT, body: lines.join('\n') };
}

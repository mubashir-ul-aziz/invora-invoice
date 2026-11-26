import type { AccountSignInOutcome, AccountSignOutOutcome } from '@/data/account/AccountService';
import { differentAccountMessage } from '@/domain/identity/accountAccess';
import type { ToastType } from '@/state/toastStore';

export interface AccountMessage {
  type: ToastType;
  title: string;
  message: string;
}

/** Development builds also show the developer-facing reason (never a token). */
function withDetail(message: string, detail: string | undefined): string {
  return __DEV__ && detail ? `${message}\n\n[Development] ${detail}` : message;
}

/** What to tell the user after a sign-in attempt; null when nothing should be shown (they closed the chooser). */
export function signInOutcomeMessage(outcome: AccountSignInOutcome): AccountMessage | null {
  switch (outcome.status) {
    case 'signed_in': {
      const who = outcome.identity.email ?? outcome.identity.displayName ?? 'your Google account';
      if (outcome.previousPlanNotCarried) {
        return {
          type: 'info',
          title: `Signed in as ${who}`,
          message:
            'Your earlier subscription is not linked to this account yet. Open Account → Restore Purchases to move it here.',
        };
      }
      if (outcome.subscription === 'network_error') {
        return {
          type: 'info',
          title: `Signed in as ${who}`,
          message: "Your subscription will be checked as soon as you're back online.",
        };
      }
      if (outcome.subscription === 'failed') {
        return {
          type: 'info',
          title: `Signed in as ${who}`,
          message: "Your subscription couldn't be checked right now. Use Refresh Plan in Account to try again.",
        };
      }
      return { type: 'success', title: 'Signed in', message: `Signed in as ${who}.` };
    }
    case 'already_signed_in':
    case 'cancelled':
      return null;
    case 'different_account':
      return { type: 'error', title: 'Different Google account', message: differentAccountMessage(outcome.ownerEmailHint) };
    case 'failed':
      return { type: 'error', title: "Couldn't sign in", message: withDetail(outcome.message, outcome.detail) };
  }
}

export function signOutOutcomeMessage(outcome: AccountSignOutOutcome): AccountMessage | null {
  switch (outcome.status) {
    case 'signed_out':
      return {
        type: 'success',
        title: 'Signed out',
        message: 'Your data is still on this device and viewable. Sign in again to make changes.',
      };
    case 'not_signed_in':
      return null;
    case 'network_error':
      return {
        type: 'error',
        title: 'No connection',
        message: 'Connect to the internet to sign out, so your subscription is safely disconnected. You are still signed in.',
      };
    case 'failed':
      return { type: 'error', title: "Couldn't sign out", message: `${outcome.message} You are still signed in.` };
  }
}

export const SIGN_OUT_CONFIRMATION = {
  title: 'Sign out?',
  message:
    'Nothing is deleted: your invoices, customers, items and business profile stay on this device. ' +
    'While signed out they are read-only, and your subscription returns when you sign in again.',
};

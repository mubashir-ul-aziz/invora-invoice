import { create } from 'zustand';

import { getAccountService } from '@/data/container';
import type {
  AccountService,
  AccountSignInOutcome,
  AccountSignOutOutcome,
  PurchaseAccountGate,
} from '@/data/account/AccountService';
import { isBusinessReadOnly, isSignedIn } from '@/domain/identity/accountAccess';
import type { UserIdentity } from '@/domain/identity/types';

import { setBusinessReadOnlySource } from './businessWriteGuard';

export interface AccountProfile {
  name: string | null;
  email: string | null;
}

interface AccountState {
  /** False until the identity row has been read once. Until then nothing is treated as signed in or read-only. */
  resolved: boolean;
  identity: UserIdentity | null;
  signedIn: boolean;
  /** Business data is read-only: an account was used on this device and nobody is signed in now. */
  readOnly: boolean;
  /** Name/email of the signed-in Google account; null when signed out. */
  profile: AccountProfile | null;
  /** Masked email of the account that owns this device's data (kept after Sign Out); null if unknown or unclaimed. */
  ownerEmailHint: string | null;
  /** A sign-in or sign-out is running. */
  busy: 'signing_in' | 'signing_out' | null;
  /** Whether this build can sign in at all. */
  signInAvailable: boolean;

  /** Reads the identity row (creating the guest row on first launch). Safe to call repeatedly. */
  init: () => Promise<void>;
  signIn: () => Promise<AccountSignInOutcome>;
  signOut: () => Promise<AccountSignOutOutcome>;
  /** The sign-in gate in front of every purchase. See `AccountService.ensureReadyForPurchase`. */
  ensureReadyForPurchase: () => Promise<PurchaseAccountGate>;
  /** See `AccountService.getSupportAccountReference`. Never throws; null for a guest. */
  getSupportAccountReference: () => Promise<string | null>;
}

function derive(identity: UserIdentity | null) {
  const signedIn = isSignedIn(identity);
  return {
    identity,
    signedIn,
    readOnly: isBusinessReadOnly(identity),
    profile: signedIn && identity ? { name: identity.displayName, email: identity.email } : null,
    ownerEmailHint: identity?.ownerEmailHint ?? null,
  };
}

/**
 * The UI-facing account store: who is signed in, read-only state, and the
 * Sign In / Sign Out / purchase-gate actions. State is updated from the
 * identity row each action returns, so the header menu reflects a change
 * the moment it happens. Dependencies resolve lazily so importing this
 * module never touches SQLite, RevenueCat or the Google SDK.
 */
export function createAccountStore(getService: () => AccountService = getAccountService) {
  let initializing: Promise<void> | null = null;

  return create<AccountState>((set, get) => {
    const applyIdentity = (identity: UserIdentity | null) => set({ ...derive(identity), resolved: true });

    const reload = async () => {
      try {
        applyIdentity(await getService().getIdentity());
      } catch {
        // Storage unavailable: leave the last known state.
      }
    };

    return {
      resolved: false,
      identity: null,
      signedIn: false,
      readOnly: false,
      profile: null,
      ownerEmailHint: null,
      busy: null,
      signInAvailable: false,

      init: () => {
        if (!initializing) {
          initializing = (async () => {
            try {
              const service = getService();
              set({ signInAvailable: service.isSignInAvailable() });
              applyIdentity(await service.getIdentity());
            } catch {
              // Can't read the identity: run as a guest (never read-only) rather than block the app.
              set({ resolved: true });
            }
          })();
        }
        return initializing;
      },

      signIn: async () => {
        if (get().busy) {
          return { status: 'failed', message: 'Please wait — your account is being updated.' };
        }
        set({ busy: 'signing_in' });
        try {
          const outcome = await getService().signIn();
          if (outcome.status === 'signed_in' || outcome.status === 'already_signed_in') {
            applyIdentity(outcome.identity);
          }
          return outcome;
        } catch (error) {
          return { status: 'failed', message: error instanceof Error ? error.message : 'Sign-in failed. Please try again.' };
        } finally {
          set({ busy: null });
        }
      },

      signOut: async () => {
        if (get().busy) {
          return { status: 'failed', message: 'Please wait — your account is being updated.' };
        }
        set({ busy: 'signing_out' });
        try {
          const outcome = await getService().signOut();
          if (outcome.status === 'signed_out') {
            applyIdentity(outcome.identity);
          } else {
            await reload();
          }
          return outcome;
        } catch (error) {
          return { status: 'failed', message: error instanceof Error ? error.message : 'Could not sign out. Please try again.' };
        } finally {
          set({ busy: null });
        }
      },

      ensureReadyForPurchase: async () => {
        if (get().busy) {
          return { status: 'sign_in_failed', message: 'Please wait — your account is being updated.' };
        }
        set({ busy: 'signing_in' });
        try {
          return await getService().ensureReadyForPurchase();
        } catch (error) {
          return { status: 'sign_in_failed', message: error instanceof Error ? error.message : 'Sign-in failed. Please try again.' };
        } finally {
          set({ busy: null });
          // A sign-in may have happened inside the gate.
          await reload();
        }
      },

      getSupportAccountReference: async () => {
        try {
          return await getService().getSupportAccountReference();
        } catch {
          return null;
        }
      },
    };
  });
}

/** App-wide singleton store, wired to the real services. */
export const useAccountStore = createAccountStore();

// The business stores' write guard reads the lock from here (see `businessWriteGuard.ts`).
setBusinessReadOnlySource(() => useAccountStore.getState().readOnly);

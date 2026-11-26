import { useCallback } from 'react';
import { Alert } from 'react-native';

import { useAccountStore } from '@/state/accountStore';
import { toast } from '@/state/toastStore';

import { SIGN_OUT_CONFIRMATION, signInOutcomeMessage, signOutOutcomeMessage } from './accountMessages';

/** Sign In / Sign Out with the app's standard confirmation and toasts — shared by the header menu and the Account screen. */
export function useAccountActions() {
  const signInAction = useAccountStore((state) => state.signIn);
  const signOutAction = useAccountStore((state) => state.signOut);

  const signIn = useCallback(async () => {
    const message = signInOutcomeMessage(await signInAction());
    if (message) {
      toast.show(message.type, message);
    }
  }, [signInAction]);

  const signOut = useCallback(() => {
    Alert.alert(SIGN_OUT_CONFIRMATION.title, SIGN_OUT_CONFIRMATION.message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          const message = signOutOutcomeMessage(await signOutAction());
          if (message) {
            toast.show(message.type, message);
          }
        },
      },
    ]);
  }, [signOutAction]);

  return { signIn, signOut };
}

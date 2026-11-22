import { useCallback, useEffect, useRef } from 'react';

import { hasValidBusinessProfile } from '@/domain/business/validation';
import { useBusinessCardStore } from '@/state/businessCardStore';
import { useBusinessProfileStore } from '@/state/businessProfileStore';
import { toast } from '@/state/toastStore';

export interface BusinessSetupNavigation {
  navigate: (screen: 'EditBusiness', params: { onSaved: () => void }) => void;
}

/**
 * Business details are mandatory before an invoice can be created, and only
 * then — the rest of the app stays usable without them.
 *
 * `requireBusiness(proceed)` runs `proceed` right away when a valid business
 * profile is saved. Otherwise it opens the existing Business form
 * (`EditBusiness`, unchanged apart from its optional `onSaved` hook) and runs
 * `proceed` only after the details are saved; backing out of the form simply
 * returns to the previous screen and nothing is started. It never touches the
 * invoice draft, so an in-progress draft survives the detour.
 *
 * If the profile hasn't loaded yet, the request waits for the load instead of
 * guessing.
 */
export function useRequireBusinessProfile(navigation: BusinessSetupNavigation) {
  const { status, profile, load } = useBusinessProfileStore();
  const { status: cardStatus, load: loadCard } = useBusinessCardStore();
  const pending = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (status === 'idle') {
      void load();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openSetup = useCallback(
    (proceed: () => void) => {
      // The Business form expects both slices of the business row to be loaded (see `EditBusinessScreen`).
      if (cardStatus === 'idle' || cardStatus === 'error') {
        void loadCard();
      }
      toast.info({ title: 'Add your business details', message: 'They are needed before you create your first invoice.' });
      navigation.navigate('EditBusiness', { onSaved: proceed });
    },
    [cardStatus, loadCard, navigation],
  );

  // Resolve a request made while the profile was still loading.
  useEffect(() => {
    const proceed = pending.current;
    if (!proceed) {
      return;
    }
    if (status === 'ready') {
      pending.current = null;
      if (hasValidBusinessProfile(profile)) {
        proceed();
      } else {
        openSetup(proceed);
      }
    } else if (status === 'error') {
      pending.current = null;
      toast.error({ title: "Couldn't check business details", message: 'Please try again.' });
    }
  }, [status, profile, openSetup]);

  return useCallback(
    (proceed: () => void) => {
      if (hasValidBusinessProfile(profile)) {
        proceed();
        return;
      }
      if (status === 'ready') {
        openSetup(proceed);
        return;
      }
      pending.current = proceed;
      if (status === 'idle' || status === 'error') {
        void load();
      }
    },
    [profile, status, load, openSetup],
  );
}

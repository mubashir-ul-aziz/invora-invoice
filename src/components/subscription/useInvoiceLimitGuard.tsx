import React, { useCallback, useState } from 'react';

import { useRequireBusinessProfile, type BusinessSetupNavigation } from '@/components/business/useRequireBusinessProfile';
import { useSubscription } from '@/state/useSubscription';

import { InvoiceLimitModal } from './InvoiceLimitModal';

interface PricingNavigation {
  navigate: ((screen: 'Pricing') => void) & BusinessSetupNavigation['navigate'];
}

/**
 * The shared "starting a new invoice" guard every entry point (Dashboard,
 * Invoice List, Customer Detail, Duplicate) uses — one place wiring
 * `useSubscription().guardInvoiceCreation()` to the `InvoiceLimitModal`, so no
 * screen re-implements the modal's open/close state or re-checks the limit
 * itself (see rule against duplicating `if (plan === ...)`-style logic).
 *
 * It also requires saved business details first (`useRequireBusinessProfile`):
 * with none, the Business form opens and the new invoice starts once it's saved.
 *
 * Usage: `const { guard, modal } = useInvoiceLimitGuard(navigation); guard(startCreateInvoice);`
 * then render `{modal}` once, anywhere in the screen's JSX.
 */
export function useInvoiceLimitGuard(navigation: PricingNavigation) {
  const subscription = useSubscription();
  const requireBusiness = useRequireBusinessProfile(navigation);
  const [visible, setVisible] = useState(false);

  const guard = useCallback(
    (proceed: () => void) => {
      requireBusiness(() => subscription.guardInvoiceCreation(navigation, proceed, () => setVisible(true)));
    },
    [requireBusiness, subscription, navigation],
  );

  const modal = (
    <InvoiceLimitModal
      visible={visible}
      usage={subscription.usage}
      planLabel={subscription.currentPlan.badge}
      onDismiss={() => setVisible(false)}
      onUpgrade={() => {
        setVisible(false);
        navigation.navigate('Pricing');
      }}
    />
  );

  return { guard, modal };
}

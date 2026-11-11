import { describeSubscriptionStatus } from './entitlementMapping';
import type { NormalizedSubscription, PlanSyncState, PlanTrust, SubscriptionStatus } from './types';

export type SubscriptionBusyState = 'loading' | 'restoring' | null;

/**
 * The single status the UI shows. Transient conditions (working, offline,
 * pending) take precedence over the stored description of the subscription.
 * None of these change `plan` — a paid user who goes offline is shown as
 * `OFFLINE` but keeps their plan under the offline policy.
 */
export function deriveDisplayStatus(params: {
  subscription: NormalizedSubscription;
  plan: string;
  trust: PlanTrust;
  isOffline: boolean;
  busy: SubscriptionBusyState;
  purchasePending: boolean;
  /** `checking` with nothing trusted yet reads as LOADING, never as Free. */
  syncState?: PlanSyncState;
}): SubscriptionStatus {
  const { subscription, plan, trust, isOffline, busy, purchasePending, syncState } = params;

  if (busy === 'restoring') return 'RESTORING';
  if (busy === 'loading') return 'LOADING';
  if (syncState === 'checking' && trust === 'none') return 'LOADING';
  if (purchasePending) return 'PENDING';

  // A paid state we no longer trust must not read as "Active".
  if (trust === 'stale') return 'UNKNOWN';
  if (trust === 'expired') return 'EXPIRED';
  if (trust === 'none') return 'UNKNOWN';

  if (isOffline && trust === 'cached' && plan !== 'free') return 'OFFLINE';

  return describeSubscriptionStatus(subscription);
}

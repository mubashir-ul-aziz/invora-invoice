import { useBusinessCardStore } from './businessCardStore';
import { useBusinessProfileStore } from './businessProfileStore';
import { useCustomerActivityStore } from './customerActivityStore';
import { useCustomerBalancesStore } from './customerBalancesStore';
import { useCustomUnitsStore } from './customUnitsStore';
import { useCustomerStore } from './customerStore';
import { useDashboardStore } from './dashboardStore';
import { useInvoiceDraftStore } from './invoiceDraftStore';
import { useInvoiceSettingsStore } from './invoiceSettingsStore';
import { useInvoiceStore } from './invoiceStore';
import { useInvoiceTypeStore } from './invoiceTypeStore';
import { useItemStore } from './itemStore';
import { usePaymentMethodStore } from './paymentMethodStore';
import { usePaymentStore } from './paymentStore';
import { useSubscriptionStore } from './subscriptionStore';

/**
 * After a restore replaced the database, every store still holds the old
 * data in memory. This reloads each one from the (restored) database —
 * best-effort, one failure doesn't stop the rest — drops any half-written
 * invoice draft (it may reference customers/items that no longer exist),
 * reloads the per-customer balances and the open customer's activity (so a
 * screen still on the stack doesn't show pre-restore numbers), and re-checks
 * the subscription with RevenueCat (`refreshAfterRestore` — unchanged
 * subscription logic).
 */
export async function refreshAppDataAfterRestore(): Promise<void> {
  const loaders: (() => Promise<void>)[] = [
    useBusinessCardStore.getState().load,
    useBusinessProfileStore.getState().load,
    useCustomUnitsStore.getState().load,
    useCustomerStore.getState().load,
    useDashboardStore.getState().load,
    useInvoiceSettingsStore.getState().load,
    useInvoiceStore.getState().load,
    useInvoiceTypeStore.getState().load,
    useItemStore.getState().load,
    usePaymentMethodStore.getState().load,
    usePaymentStore.getState().load,
  ];
  useInvoiceDraftStore.getState().reset();
  await Promise.all(loaders.map((load) => load().catch(() => undefined)));

  const customerIds = useCustomerStore.getState().customers.map((customer) => customer.id);
  const openCustomerId = useCustomerActivityStore.getState().customerId;
  await Promise.all([
    useCustomerBalancesStore.getState().loadMany(customerIds).catch(() => undefined),
    openCustomerId ? useCustomerActivityStore.getState().load(openCustomerId).catch(() => undefined) : Promise.resolve(),
  ]);

  await useSubscriptionStore.getState().refreshAfterRestore();
}

import { Alert } from 'react-native';

/**
 * Restore Purchases can move a Google Play subscription from another Metriqo
 * account to this one (RevenueCat "Transfer to new App User ID"). When that
 * can happen (`mayMove`: no active plan here), ask first; otherwise restore
 * straight away. Restore only ever runs from this explicit tap.
 */
export function confirmRestore(mayMove: boolean, restore: () => void): void {
  if (!mayMove) {
    restore();
    return;
  }
  Alert.alert(
    'Restore purchases?',
    'If your Google Play subscription is linked to another Metriqo account, restoring moves it to this one, and the other account loses it. Your invoices and customers are not affected.',
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore', onPress: restore },
    ],
  );
}

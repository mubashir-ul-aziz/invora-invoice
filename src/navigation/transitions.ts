import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';

import type { RootStackParamList } from './types';

type TransitionOptions = Pick<NativeStackNavigationOptions, 'animation' | 'animationDuration'>;

/** Screens that always start a new task, so they rise from the bottom. */
const NEW_TASK_SCREENS = new Set<keyof RootStackParamList>(['CreateCustomer', 'CreateItem', 'RecordPayment']);

/** iOS only (its default is 500 ms); Android uses the system's own duration. */
const SLIDE_UP_MS = 300;

function startsNewTask(route: { name: string; params?: object }): boolean {
  if (NEW_TASK_SCREENS.has(route.name as keyof RootStackParamList)) {
    return true;
  }
  const params = (route.params ?? {}) as Record<string, unknown>;
  return (
    // The pickers that open the create-invoice and record-payment flows. (The item picker is a step inside one.)
    (route.name === 'CustomerList' && !!params.onSelectCustomer) ||
    (route.name === 'InvoiceList' && !!params.onSelectInvoice) ||
    // Without a `methodId` the form adds a new payment method.
    (route.name === 'PaymentMethodForm' && !params.methodId)
  );
}

/**
 * How a stack screen enters, and leaves in reverse: new tasks rise from the bottom, everything else slides in from
 * the right. With the device's "reduce motion" setting on, every screen just fades. No effect on web.
 */
export function screenTransition(route: { name: string; params?: object }, reduceMotion: boolean): TransitionOptions {
  // A brief loader that replaces itself with `CreateInvoiceItems`, which does the sliding. Animating both would show
  // two transitions in a row.
  if (route.name === 'EditInvoice') {
    return { animation: 'none' };
  }
  if (reduceMotion) {
    return { animation: 'fade' };
  }
  if (startsNewTask(route)) {
    return { animation: 'slide_from_bottom', animationDuration: SLIDE_UP_MS };
  }
  // Android only; iOS resolves this to its native push, which keeps swipe-back.
  return { animation: 'ios_from_right' };
}

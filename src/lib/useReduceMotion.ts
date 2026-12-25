import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

// One device listener for the whole app: every sheet and dialog reads this, and one that mounts later gets the right
// value on its first frame.
let reduceMotion = false;
let started = false;
const listeners = new Set<() => void>();

function update(next: boolean) {
  if (next !== reduceMotion) {
    reduceMotion = next;
    listeners.forEach((listener) => listener());
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    // If it can't be read on this device, keep the normal transitions.
    AccessibilityInfo.isReduceMotionEnabled().then(update, () => {});
  }
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => reduceMotion;

/** Whether the device's "reduce motion" / "remove animations" setting is on. Updates if it changes while the app is open. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

import { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { promptImmediateUpdateIfAvailable } from '@/lib/appUpdate';

/**
 * Forces the latest Play Store build: checks on launch and every time the app
 * returns to the foreground, opening Play's full-screen update flow when a
 * newer version is published. Backing out of that flow returns to the app,
 * which counts as a foreground return, so the update screen opens again.
 */
export function useImmediateAppUpdate() {
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    promptImmediateUpdateIfAvailable();

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (/inactive|background/.test(appState.current) && nextState === 'active') {
        promptImmediateUpdateIfAvailable();
      }
      appState.current = nextState;
    });
    return () => subscription.remove();
  }, []);
}

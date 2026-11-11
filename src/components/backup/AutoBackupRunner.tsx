import React, { useEffect, useRef } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { subscribeToDataChanges } from '@/data/db/client';
import { BACKED_UP_SQL_TABLES } from '@/data/db/schema';
import { useBackupStore } from '@/state/backupStore';

interface Props {
  children: React.ReactNode;
}

const BACKED_UP = new Set<string>(BACKED_UP_SQL_TABLES);

/**
 * Wires automatic Google Drive backup into the app's lifecycle. Wraps the
 * whole app (see `App.tsx`) purely for its effects — it never gates or delays
 * rendering `children`.
 *
 *  - On mount: loads backup settings and starts `AutoBackupScheduler`
 *    (startup check; connectivity-restored and lock-idle listeners).
 *  - On every background → foreground transition: re-checks.
 *  - On every change to a backed-up table (SQLite update hook): tells the
 *    scheduler, which backs up 2 minutes after the last change.
 *
 * **Foreground only.** Timers live only while the JS runtime does; when the
 * app is killed, the persisted `backup_state` makes the next start pick up
 * where it left off. There is no OS background task (see
 * `METRIQO_AUTO_BACKUP_IMPLEMENTATION.md`).
 */
export function AutoBackupRunner({ children }: Props) {
  const load = useBackupStore((state) => state.load);
  const startAutomaticBackup = useBackupStore((state) => state.startAutomaticBackup);
  const checkAutomaticBackup = useBackupStore((state) => state.checkAutomaticBackup);
  const notifyDataChanged = useBackupStore((state) => state.notifyDataChanged);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    void load();
    return startAutomaticBackup();
  }, [load, startAutomaticBackup]);

  useEffect(
    () =>
      subscribeToDataChanges((tableName) => {
        if (BACKED_UP.has(tableName)) notifyDataChanged();
      }),
    [notifyDataChanged],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (/inactive|background/.test(appState.current) && nextState === 'active') {
        void checkAutomaticBackup('foreground');
      }
      appState.current = nextState;
    });
    return () => subscription.remove();
  }, [checkAutomaticBackup]);

  return <>{children}</>;
}

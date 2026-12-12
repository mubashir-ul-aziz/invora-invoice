import * as Application from 'expo-application';
import SpInAppUpdates, { IAUUpdateKind } from 'sp-react-native-in-app-updates';

let inAppUpdates: SpInAppUpdates | null = null;
let checking = false;

/**
 * Asks Google Play whether a newer Metriqo build is published and, if so,
 * opens Play's full-screen "Update" flow (IMMEDIATE mode) over the app.
 *
 * Play compares by `versionCode` (EAS `autoIncrement` bumps it on every
 * production build), so the installed build number is compared as an integer,
 * not the `1.0.x` version name. Play only reports an update for installs that
 * came from the Play Store, so debug/sideloaded builds always see "no update".
 *
 * Fail-safe: any Play/network error is swallowed and the app keeps running.
 */
export async function promptImmediateUpdateIfAvailable(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    inAppUpdates ??= new SpInAppUpdates(false);
    const result = await inAppUpdates.checkNeedsUpdate({
      curVersion: Application.nativeBuildVersion ?? '0',
      customVersionComparator: compareVersionCodes,
    });
    // The library types `other` as Android|iOS; on Android it is always the Play info.
    const immediateAllowed = 'isImmediateUpdateAllowed' in result.other && result.other.isImmediateUpdateAllowed;
    if (result.shouldUpdate && immediateAllowed) {
      await inAppUpdates.startUpdate({ updateType: IAUUpdateKind.IMMEDIATE });
    }
  } catch {
    // Not installed from Play, offline, or Play services unavailable — carry on.
  } finally {
    checking = false;
  }
}

/** Play's `versionCode` and the installed build number are plain integers. */
export function compareVersionCodes(storeVersion: string, installedVersion: string): -1 | 0 | 1 {
  const store = Number.parseInt(storeVersion, 10) || 0;
  const installed = Number.parseInt(installedVersion, 10) || 0;
  return store > installed ? 1 : store < installed ? -1 : 0;
}

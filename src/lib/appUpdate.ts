/**
 * In-app updates use Google Play's API, so they exist only on Android
 * (see `appUpdate.android.ts`). On iOS and web this is a no-op, which also
 * keeps the Android-only native module out of those bundles.
 */
export async function promptImmediateUpdateIfAvailable(): Promise<void> {}

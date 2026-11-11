import * as StoreReview from 'expo-store-review';

/** The native Google Play In-App Review API, behind a seam so tests can fake it. */
export interface StoreReviewClient {
  /** False on devices without Google Play, on emulators without Play Services, in Expo Go, etc. */
  isAvailable(): Promise<boolean>;
  /** Asks Play to show its review card. Play decides (quota) whether it actually appears — there is no result. */
  requestReview(): Promise<void>;
}

export const expoStoreReviewClient: StoreReviewClient = {
  isAvailable: () => StoreReview.isAvailableAsync(),
  requestReview: () => StoreReview.requestReview(),
};

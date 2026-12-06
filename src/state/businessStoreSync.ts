import type { StoreApi, UseBoundStore } from 'zustand';

/** The slice of a store this link needs: its load status and a `load()` that re-reads the repository. */
interface LoadableState {
  status: string;
  load: () => Promise<void>;
}

type LoadableStore = UseBoundStore<StoreApi<LoadableState>>;

/**
 * M-04: the business profile and the invoice settings are two views of the same `business` row, each with its own
 * store. Currency (and prefix) can be saved through either one — Business profile or Invoice Settings — but the
 * currency every money amount is shown in comes from the profile store (`CurrencyProvider`), and the Settings rows
 * read the settings store. Saving through one left the other stale until a reload: "$45.50" in the line editor on a
 * EUR business, or "€" on the Settings currency row after switching back to USD.
 *
 * Linking them: whenever one finishes a save, the other re-reads the row — if it has already been loaded (a store
 * that was never loaded reads fresh data the first time it is used anyway). Returns an unsubscribe function.
 */
export function linkBusinessStores(...candidates: LoadableStore[]): () => void {
  // Tests sometimes swap a store hook for a plain function; only real stores can be linked.
  const stores = candidates.filter(
    (store) => typeof store?.subscribe === 'function' && typeof store?.getState === 'function',
  );
  const unsubscribes = stores.map((store) =>
    store.subscribe((state, previous) => {
      if (previous.status !== 'saving' || state.status !== 'ready') {
        return;
      }
      for (const other of stores) {
        if (other === store) continue;
        const { status, load } = other.getState();
        if (status === 'ready' || status === 'error') {
          void load();
        }
      }
    }),
  );
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}

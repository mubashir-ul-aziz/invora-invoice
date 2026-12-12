/**
 * Jest-only helpers for screens that register header actions via
 * `useContextualMenu`. Screen tests render a screen on its own with a mock
 * `navigation` (no `AppHeader`), so these read the actions the screen handed
 * to `navigation.setOptions` and run them the way the header's ☰ menu does.
 * The menu's own UI (open/close, X, backdrop, Android back) is covered by
 * `ContextualMenu.test.tsx`. Never imported by app code.
 */
import { act, waitFor } from '@testing-library/react-native';

import type { ContextualMenuItem, ContextualMenuScreenOptions } from '@/components/shared/ContextualMenu';

export type MenuNavigation<T> = T & { setOptions: jest.Mock };

/** A copy of `navigation` with a fresh `setOptions` mock that records the screen's contextual menu. */
export function withContextualMenu<T extends object>(navigation: T): MenuNavigation<T> {
  return { ...navigation, setOptions: jest.fn() };
}

/** The contextual menu most recently registered through `navigation.setOptions` (empty if none). */
export function contextualMenuItems(navigation: { setOptions: jest.Mock }): ContextualMenuItem[] {
  const calls = navigation.setOptions.mock.calls;
  for (let index = calls.length - 1; index >= 0; index -= 1) {
    const options = calls[index][0] as ContextualMenuScreenOptions | undefined;
    if (options && 'contextualMenu' in options) {
      return options.contextualMenu ?? [];
    }
  }
  return [];
}

/** Waits for the screen to register the action with this `testID`, then selects it (as tapping it in the ☰ sheet does). */
export async function pressContextualAction(navigation: { setOptions: jest.Mock }, testID: string): Promise<void> {
  let item: ContextualMenuItem | undefined;
  await waitFor(() => {
    item = contextualMenuItems(navigation).find((candidate) => candidate.testID === testID);
    expect(item).toBeTruthy();
  });
  expect(item!.disabled).toBeFalsy();
  await act(async () => {
    await item!.onPress();
  });
}

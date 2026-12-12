import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { NativeStackHeaderProps } from '@react-navigation/native-stack';
import React, { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/shared/AppHeader';
import { ContextualMenu, useContextualMenu, type ContextualMenuItem } from '@/components/shared/ContextualMenu';
import { contextualMenuItems, withContextualMenu } from '@/lib/testing/contextualMenu';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, left: 0, right: 0, bottom: 34 } };

function renderMenu(items: ContextualMenuItem[]) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ContextualMenu items={items} />
    </SafeAreaProvider>,
  );
}

function makeItems(overrides: Partial<Record<'edit' | 'delete', Partial<ContextualMenuItem>>> = {}) {
  const edit = jest.fn();
  const remove = jest.fn();
  const items: ContextualMenuItem[] = [
    { key: 'edit', label: 'Edit Thing', icon: 'edit-2', onPress: edit, testID: 'menu-edit', ...overrides.edit },
    { key: 'delete', label: 'Delete Thing', icon: 'trash-2', onPress: remove, destructive: true, testID: 'menu-delete', ...overrides.delete },
  ];
  return { items, edit, remove };
}

type MenuView = Awaited<ReturnType<typeof renderMenu>>;
/** The sheet is only in the tree while the modal is shown. */
const sheetOpen = (view: MenuView) => view.queryByTestId('header-actions-menu-sheet') !== null;

describe('ContextualMenu (header ☰ + bottom sheet)', () => {
  it('shows a ☰ trigger; opening reveals the actions and turns the trigger into an X', async () => {
    const { items } = makeItems();
    const view = await renderMenu(items);

    expect(sheetOpen(view)).toBe(false);
    expect(view.getByTestId('header-actions-menu-trigger').props.accessibilityLabel).toBe('More actions');

    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));

    expect(sheetOpen(view)).toBe(true);
    expect(view.getByText('Edit Thing')).toBeTruthy();
    expect(view.getByText('Delete Thing')).toBeTruthy();
    expect(view.getByTestId('header-actions-menu-trigger').props.accessibilityLabel).toBe('Close actions menu');
    expect(view.getByTestId('header-actions-menu-close')).toBeTruthy();
  });

  it('the sheet sits flush on the bottom edge (no gap), padding in the bottom safe area', async () => {
    const { items } = makeItems();
    const view = await renderMenu(items);
    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));

    const style = Object.assign({}, ...[view.getByTestId('header-actions-menu-sheet').props.style].flat(Infinity).filter(Boolean));
    expect(style.marginBottom ?? 0).toBe(0);
    expect(style.bottom ?? 0).toBe(0);
    expect(style.paddingBottom).toBe(METRICS.insets.bottom);
  });

  it.each([
    ['the X', 'header-actions-menu-close'],
    ['the backdrop', 'header-actions-menu-backdrop'],
  ])('tapping %s closes the sheet without running any action', async (_name, testID) => {
    const { items, edit, remove } = makeItems();
    const view = await renderMenu(items);
    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));

    await fireEvent.press(view.getByTestId(testID));

    await waitFor(() => expect(sheetOpen(view)).toBe(false));
    expect(view.getByTestId('header-actions-menu-trigger').props.accessibilityLabel).toBe('More actions');
    expect(edit).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it('the Android back button (Modal onRequestClose) closes the sheet', async () => {
    const { items } = makeItems();
    const view = await renderMenu(items);
    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));

    await act(async () => {
      view.getByTestId('header-actions-menu-modal').props.onRequestClose();
    });

    await waitFor(() => expect(sheetOpen(view)).toBe(false));
  });

  it('selecting an action closes the sheet, then runs that action exactly once (even if tapped twice)', async () => {
    const { items, edit } = makeItems();
    const view = await renderMenu(items);
    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));

    await fireEvent.press(view.getByTestId('menu-edit'));
    await fireEvent.press(view.getByTestId('menu-edit'));
    await fireEvent.press(view.getByTestId('menu-delete'));

    await waitFor(() => expect(edit).toHaveBeenCalledTimes(1));
    expect(sheetOpen(view)).toBe(false);
    // Give any second (wrong) run time to happen.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(edit).toHaveBeenCalledTimes(1);
    expect(items[1].onPress).not.toHaveBeenCalled();
  });

  it('a disabled action is shown but does nothing', async () => {
    const { items, remove } = makeItems({ delete: { disabled: true, label: 'Deleting…' } });
    const view = await renderMenu(items);
    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));

    expect(view.getByTestId('menu-delete').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(view.getByTestId('menu-delete'));

    expect(sheetOpen(view)).toBe(true);
    expect(remove).not.toHaveBeenCalled();
  });

  it('can be reopened after an action ran', async () => {
    const { items, edit } = makeItems();
    const view = await renderMenu(items);
    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));
    await fireEvent.press(view.getByTestId('menu-edit'));
    await waitFor(() => expect(edit).toHaveBeenCalledTimes(1));

    await fireEvent.press(view.getByTestId('header-actions-menu-trigger'));
    expect(sheetOpen(view)).toBe(true);
    await fireEvent.press(view.getByTestId('menu-edit'));
    await waitFor(() => expect(edit).toHaveBeenCalledTimes(2));
  });
});

describe('useContextualMenu', () => {
  function Screen({ navigation, extra }: { navigation: { setOptions: jest.Mock }; extra: boolean }) {
    const [count, setCount] = useState(0);
    useContextualMenu(navigation, [
      { key: 'count', label: 'Count', icon: 'plus', onPress: () => countSeen.push(count), testID: 'count' },
      ...(extra ? [{ key: 'extra', label: 'Extra', icon: 'star' as const, onPress: () => undefined }] : []),
    ]);
    return (
      <Pressable testID="bump" onPress={() => setCount((value) => value + 1)}>
        <Text>{count}</Text>
      </Pressable>
    );
  }
  let countSeen: number[] = [];

  beforeEach(() => {
    countSeen = [];
  });

  it('registers once per menu shape, and each action always calls the latest handler', async () => {
    const navigation = withContextualMenu({});
    const view = await render(<Screen navigation={navigation} extra={false} />);
    expect(navigation.setOptions).toHaveBeenCalledTimes(1);

    // Re-renders with the same menu shape don't touch the header.
    await fireEvent.press(view.getByTestId('bump'));
    await fireEvent.press(view.getByTestId('bump'));
    expect(navigation.setOptions).toHaveBeenCalledTimes(1);

    // ...but the registered action still sees the screen's current state.
    contextualMenuItems(navigation)[0].onPress();
    expect(countSeen).toEqual([2]);

    await view.rerender(<Screen navigation={navigation} extra />);
    expect(navigation.setOptions).toHaveBeenCalledTimes(2);
    expect(contextualMenuItems(navigation).map((item) => item.key)).toEqual(['count', 'extra']);
  });

  it('an empty list clears the menu (no ☰ icon)', async () => {
    const navigation = withContextualMenu({});
    function Empty() {
      useContextualMenu(navigation, []);
      return null;
    }
    await render(<Empty />);
    expect(navigation.setOptions).toHaveBeenCalledWith({ contextualMenu: undefined });
  });

  it('is a no-op for a mock navigation without setOptions', async () => {
    function Bare() {
      useContextualMenu({}, [{ key: 'a', label: 'A', icon: 'edit-2', onPress: () => undefined }]);
      return <Text>ok</Text>;
    }
    const view = await render(<Bare />);
    expect(view.getByText('ok')).toBeTruthy();
  });
});

describe('AppHeader with a contextual menu', () => {
  function renderHeader(options: Record<string, unknown>) {
    const props = {
      navigation: { goBack: jest.fn() },
      route: { key: 'r1', name: 'CustomerDetail' },
      options: { title: 'Customer Detail', ...options },
      back: { title: 'Customers', href: undefined },
    } as unknown as NativeStackHeaderProps;
    return render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <AppHeader {...props} />
      </SafeAreaProvider>,
    );
  }

  it('keeps the back button, title and profile icon, and adds ☰ to the right of the profile icon', async () => {
    const { items } = makeItems();
    const view = await renderHeader({ contextualMenu: items });

    expect(view.getByTestId('header-back')).toBeTruthy();
    expect(view.getByText('Customer Detail')).toBeTruthy();
    expect(view.getByTestId('header-profile-button')).toBeTruthy();
    expect(view.getByTestId('header-actions-menu-trigger')).toBeTruthy();
    // ☰ comes after (to the right of) the profile icon in the header's right-hand row.
    const json = JSON.stringify(view.toJSON());
    expect(json.indexOf('"header-actions-menu-trigger"')).toBeGreaterThan(json.indexOf('"header-profile-button"'));
  });

  it('shows no ☰ on screens that registered no actions', async () => {
    const view = await renderHeader({});
    expect(view.getByTestId('header-profile-button')).toBeTruthy();
    expect(view.queryByTestId('header-actions-menu-trigger')).toBeNull();
  });
});

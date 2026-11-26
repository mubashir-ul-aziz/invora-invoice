import { act, fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';

import { useAccountStore } from '@/state/accountStore';
import { isBusinessDataReadOnly } from '@/state/businessWriteGuard';
import { toast } from '@/state/toastStore';

import { guardBusinessWrite } from '../guardBusinessWrite';
import { withReadOnlyGate } from '../ReadOnlyGate';

const mockNavigation = { canGoBack: () => true, goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNavigation,
}));

const initialState = useAccountStore.getState();

function EditorScreen() {
  return <Text testID="editor">Editor</Text>;
}
const GatedEditor = withReadOnlyGate(EditorScreen);

describe('read-only gate (editor screens) and guard (actions)', () => {
  let signIn: jest.Mock;

  beforeEach(() => {
    signIn = jest.fn(async () => ({ status: 'cancelled' }));
    useAccountStore.setState({ ...initialState, resolved: true, signIn });
    jest.spyOn(toast, 'show');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await act(async () => {
      useAccountStore.setState(initialState, true);
    });
  });

  it('a guest who never signed in edits normally', async () => {
    const view = await render(<GatedEditor />);
    expect(view.getByTestId('editor')).toBeTruthy();
    expect(guardBusinessWrite()).toBe(true);
    expect(toast.show).not.toHaveBeenCalled();
  });

  it('read-only after sign-out: the editor is replaced by the notice, with Sign In and Go back', async () => {
    useAccountStore.setState({ readOnly: true });
    const view = await render(<GatedEditor />);

    expect(view.queryByTestId('editor')).toBeNull();
    expect(view.getByTestId('read-only-notice')).toBeTruthy();
    await fireEvent.press(view.getByTestId('read-only-sign-in'));
    expect(signIn).toHaveBeenCalledTimes(1);
    await fireEvent.press(view.getByTestId('read-only-go-back'));
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('signing in swaps the real screen back in immediately', async () => {
    useAccountStore.setState({ readOnly: true });
    const view = await render(<GatedEditor />);

    await act(async () => {
      useAccountStore.setState({ readOnly: false, signedIn: true });
    });

    expect(view.getByTestId('editor')).toBeTruthy();
  });

  it('the action guard blocks and explains while read-only — the business stores read the same lock', async () => {
    useAccountStore.setState({ readOnly: true });

    expect(isBusinessDataReadOnly()).toBe(true);
    expect(guardBusinessWrite()).toBe(false);
    expect(toast.show).toHaveBeenCalledWith('info', expect.objectContaining({ title: 'Read-only while signed out' }));
  });
});

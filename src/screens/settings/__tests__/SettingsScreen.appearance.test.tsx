import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Appearance } from 'react-native';

import { InMemoryThemeRepository } from '@/data/theme/InMemoryThemeRepository';
import { useThemeStore } from '@/state/themeStore';

const mockThemeRepo = new InMemoryThemeRepository(null);
jest.mock('@/data/container', () => ({
  ...jest.requireActual('@/data/container'),
  getThemeRepository: () => mockThemeRepo,
}));

import { SettingsScreen } from '../SettingsScreen';

const navigation = { navigate: jest.fn(), goBack: jest.fn() };

/** Own file — see the note in `SettingsScreen.test.tsx`. */
describe('SettingsScreen Appearance', () => {
  beforeEach(() => {
    jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
    useThemeStore.setState({ preference: 'system' });
    mockThemeRepo.preference = null;
  });

  it('shows Light, Dark and System default with System selected by default', async () => {
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    expect(view.getByTestId('theme-option-system').props.accessibilityState).toEqual({ checked: true });
    expect(view.getByTestId('theme-option-light').props.accessibilityState).toEqual({ checked: false });
    expect(view.getByTestId('theme-option-dark').props.accessibilityState).toEqual({ checked: false });
  });

  it('switches and saves the choice', async () => {
    const view = await render(<SettingsScreen navigation={navigation as never} route={{} as never} />);
    await fireEvent.press(view.getByTestId('theme-option-dark'));
    await waitFor(() => expect(mockThemeRepo.preference).toBe('dark'));
    expect(useThemeStore.getState().preference).toBe('dark');
    expect(view.getByTestId('theme-option-dark').props.accessibilityState).toEqual({ checked: true });
  });
});

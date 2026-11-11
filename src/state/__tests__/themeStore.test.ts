import { Appearance } from 'react-native';

import { InMemoryThemeRepository } from '@/data/theme/InMemoryThemeRepository';
import type { ThemeRepository } from '@/data/theme/ThemeRepository';

import { createThemeStore } from '../themeStore';

describe('themeStore', () => {
  let setColorScheme: jest.SpyInstance;

  beforeEach(() => {
    setColorScheme = jest.spyOn(Appearance, 'setColorScheme').mockImplementation(() => undefined);
  });

  afterEach(() => setColorScheme.mockRestore());

  it('defaults to System Default when nothing was ever saved (fresh install)', async () => {
    const store = createThemeStore(new InMemoryThemeRepository(null));
    await store.getState().load();
    expect(store.getState().preference).toBe('system');
    expect(setColorScheme).toHaveBeenLastCalledWith('unspecified');
  });

  it('restores a saved preference', async () => {
    const store = createThemeStore(new InMemoryThemeRepository('dark'));
    await store.getState().load();
    expect(store.getState().preference).toBe('dark');
    expect(setColorScheme).toHaveBeenLastCalledWith('dark');
  });

  it('applies and saves a new choice', async () => {
    const repo = new InMemoryThemeRepository(null);
    const store = createThemeStore(repo);
    await store.getState().load();
    await store.getState().setPreference('light');
    expect(store.getState().preference).toBe('light');
    expect(repo.preference).toBe('light');
    expect(setColorScheme).toHaveBeenLastCalledWith('light');

    // A new store (next app launch) reads it back.
    const next = createThemeStore(repo);
    await next.getState().load();
    expect(next.getState().preference).toBe('light');
  });

  it('reverts when saving fails', async () => {
    const broken: ThemeRepository = {
      getPreference: async () => 'light',
      savePreference: () => Promise.reject(new Error('disk full')),
    };
    const store = createThemeStore(broken);
    await store.getState().load();
    await expect(store.getState().setPreference('dark')).rejects.toThrow('disk full');
    expect(store.getState().preference).toBe('light');
    expect(setColorScheme).toHaveBeenLastCalledWith('light');
  });

  it('follows the device when the saved value cannot be read', async () => {
    const broken: ThemeRepository = {
      getPreference: () => Promise.reject(new Error('db')),
      savePreference: async () => undefined,
    };
    const store = createThemeStore(broken);
    await store.getState().load();
    expect(store.getState().preference).toBe('system');
  });
});

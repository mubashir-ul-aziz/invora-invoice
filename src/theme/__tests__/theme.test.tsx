import { act, render } from '@testing-library/react-native';
import React from 'react';
import { Text, View } from 'react-native';

import { useThemeStore } from '@/state/themeStore';

import { darkColors, lightColors } from '../colors';
import { makeStyles, useTheme } from '../theme';

// A controllable stand-in for the device's Light/Dark setting.
let mockDeviceScheme: 'light' | 'dark' = 'light';
const mockListeners = new Set<() => void>();
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => {
  const ReactActual = jest.requireActual('react');
  return {
    __esModule: true,
    default: () =>
      ReactActual.useSyncExternalStore(
        (listener: () => void) => {
          mockListeners.add(listener);
          return () => mockListeners.delete(listener);
        },
        () => mockDeviceScheme,
      ),
  };
});

function setDeviceScheme(scheme: 'light' | 'dark') {
  mockDeviceScheme = scheme;
  mockListeners.forEach((listener) => listener());
}

const useStyles = makeStyles((colors) => ({ box: { backgroundColor: colors.background } }));
const seenSheets: object[] = [];

function Probe() {
  const { scheme } = useTheme();
  const styles = useStyles();
  seenSheets.push(styles);
  return (
    <View testID="probe" style={styles.box}>
      <Text testID="scheme">{scheme}</Text>
    </View>
  );
}

describe('useTheme / makeStyles', () => {
  beforeEach(() => {
    seenSheets.length = 0;
    setDeviceScheme('light');
    useThemeStore.setState({ preference: 'system' });
  });

  it('System Default follows the device live, without a restart', async () => {
    const view = await render(<Probe />);
    expect(view.getByTestId('scheme').props.children).toBe('light');
    expect(view.getByTestId('probe')).toHaveStyle({ backgroundColor: lightColors.background });

    await act(async () => setDeviceScheme('dark'));
    expect(view.getByTestId('scheme').props.children).toBe('dark');
    expect(view.getByTestId('probe')).toHaveStyle({ backgroundColor: darkColors.background });

    await act(async () => setDeviceScheme('light'));
    expect(view.getByTestId('scheme').props.children).toBe('light');
  });

  it('an explicit Light or Dark choice ignores the device setting', async () => {
    const view = await render(<Probe />);
    await act(async () => useThemeStore.setState({ preference: 'light' }));
    await act(async () => setDeviceScheme('dark'));
    expect(view.getByTestId('scheme').props.children).toBe('light');

    await act(async () => useThemeStore.setState({ preference: 'dark' }));
    await act(async () => setDeviceScheme('light'));
    expect(view.getByTestId('scheme').props.children).toBe('dark');
  });

  it('builds each palette’s style sheet once and reuses it', async () => {
    const view = await render(<Probe />);
    await act(async () => setDeviceScheme('dark'));
    await act(async () => setDeviceScheme('light'));
    view.rerender(<Probe />);
    const [firstLight] = seenSheets;
    const lightSheets = seenSheets.filter((sheet) => sheet === firstLight);
    expect(new Set(seenSheets).size).toBe(2);
    expect(lightSheets.length).toBeGreaterThan(1);
  });
});

describe('palettes', () => {
  it('light and dark define exactly the same tokens', () => {
    expect(Object.keys(darkColors).sort()).toEqual(Object.keys(lightColors).sort());
  });
});

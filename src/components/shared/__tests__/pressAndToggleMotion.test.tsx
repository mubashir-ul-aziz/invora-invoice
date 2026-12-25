import { act, fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { Platform, StyleSheet, Text } from 'react-native';

import { PRESS_SCALE } from '@/theme/motion';

import { PressableScale } from '../PressableScale';
import { SegmentedToggle } from '../SegmentedToggle';
import { ToggleSwitch } from '../ToggleSwitch';

const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const styleOf = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const transformOf = (node: { props: { style?: unknown } }, key: string) =>
  (styleOf(node).transform as Record<string, number>[]).find((t) => key in t)![key];

describe('press and toggle motion', () => {
  const realOS = Platform.OS;
  beforeEach(() => {
    jest.useFakeTimers();
    // Jest doesn't step native-driver animations; web uses the JS driver, so the values can be read here.
    Platform.OS = 'web' as typeof Platform.OS;
  });
  afterEach(() => {
    Platform.OS = realOS;
    jest.useRealTimers();
  });

  it('shrinks while held, keeps the pressed style, and springs back on release', async () => {
    await render(
      <PressableScale testID="b" onPress={jest.fn()} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
        <Text>Go</Text>
      </PressableScale>,
    );
    expect(transformOf(screen.getByTestId('b'), 'scale')).toBe(1);

    await fireEvent(screen.getByTestId('b'), 'pressIn');
    await advance(300);
    expect(transformOf(screen.getByTestId('b'), 'scale')).toBeCloseTo(PRESS_SCALE);
    expect(styleOf(screen.getByTestId('b')).opacity).toBe(0.75);

    await fireEvent(screen.getByTestId('b'), 'pressOut');
    await advance(300);
    expect(transformOf(screen.getByTestId('b'), 'scale')).toBeCloseTo(1);
    expect(styleOf(screen.getByTestId('b')).opacity).toBe(1);
  });

  it('lets go when it is disabled while held', async () => {
    const button = (disabled: boolean) => (
      <PressableScale testID="b" onPress={jest.fn()} disabled={disabled}>
        <Text>Save</Text>
      </PressableScale>
    );
    const view = await render(button(false));
    await fireEvent(screen.getByTestId('b'), 'pressIn');
    await advance(300);
    await view.rerender(button(true));
    await advance(300);
    expect(transformOf(screen.getByTestId('b'), 'scale')).toBeCloseTo(1);
  });

  it('does not shrink a card that has no action', async () => {
    await render(
      <PressableScale testID="b">
        <Text>Read-only</Text>
      </PressableScale>,
    );
    await fireEvent(screen.getByTestId('b'), 'pressIn');
    await advance(300);
    expect(transformOf(screen.getByTestId('b'), 'scale')).toBe(1);
  });

  it('slides the switch thumb between off and on, and starts in place', async () => {
    const thumbX = () => transformOf(screen.getByTestId('s').children[1] as never, 'translateX');
    const view = await render(<ToggleSwitch checked testID="s" />);
    expect(thumbX()).toBe(20);

    await view.rerender(<ToggleSwitch checked={false} testID="s" />);
    await advance(60);
    expect(thumbX()).toBeGreaterThan(0);
    expect(thumbX()).toBeLessThan(20);
    await advance(300);
    expect(thumbX()).toBeCloseTo(0);
  });

  it('slides the segmented highlight to the selected option', async () => {
    const options = [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ];
    const toggle = (value: string) => <SegmentedToggle options={options} value={value} onChange={jest.fn()} testID="t" />;
    const track = () => screen.getByTestId('t').children[0] as never as { props: { style?: unknown }; children: never[] };
    const view = await render(toggle('a'));
    await fireEvent(track() as never, 'layout', { nativeEvent: { layout: { width: 203 } } });
    expect(styleOf(track().children[0]).width).toBe(100);
    expect(transformOf(track().children[0], 'translateX')).toBe(0);

    await view.rerender(toggle('b'));
    await advance(400);
    expect(transformOf(track().children[0], 'translateX')).toBeCloseTo(103);
  });
});

import { act, render, renderHook, screen } from '@testing-library/react-native';
import React from 'react';
import { Text, View } from 'react-native';

import { useStableKeys } from '@/lib/useStableKeys';

import { AnimatedRows } from '../AnimatedRows';

const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
const list = (names: string[]) => (
  <View testID="list">
    <AnimatedRows gap={8}>
      {names.map((name) => (
        <Text key={name}>{name}</Text>
      ))}
    </AnimatedRows>
  </View>
);
/** Row names in the order drawn, including one still collapsing. */
const drawn = () =>
  screen.getAllByText(/./, { includeHiddenElements: true }).map((node) => String(node.props.children));

describe('AnimatedRows', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('keeps a removed row in its place until it has collapsed', async () => {
    const view = await render(list(['a', 'b', 'c']));
    await view.rerender(list(['a', 'c']));
    await advance(60);
    expect(drawn()).toEqual(['a', 'b', 'c']);
    // Already gone for screen readers.
    expect(screen.queryByText('b', { includeHiddenElements: false })).toBeNull();

    await advance(400);
    expect(drawn()).toEqual(['a', 'c']);
  });

  it('handles removing the first row, several at once, and all of them', async () => {
    const view = await render(list(['a', 'b', 'c', 'd']));
    await view.rerender(list(['c', 'd']));
    await advance(60);
    expect(drawn()).toEqual(['a', 'b', 'c', 'd']);
    await view.rerender(list([]));
    await advance(500);
    expect(screen.queryAllByText(/./, { includeHiddenElements: true })).toHaveLength(0);
  });

  it('shows a new row at rest once it has grown in', async () => {
    const view = await render(list(['a']));
    await view.rerender(list(['a', 'b']));
    await advance(500);
    expect(drawn()).toEqual(['a', 'b']);
    const row = screen.getByTestId('list').children[1] as { props: { style?: unknown } };
    expect(row.props.style).toBeFalsy();
  });

  it('keeps a row that comes back while it is leaving', async () => {
    const view = await render(list(['a', 'b']));
    await view.rerender(list(['a']));
    await advance(60);
    await view.rerender(list(['a', 'b']));
    await advance(600);
    expect(drawn()).toEqual(['a', 'b']);
  });
});

describe('useStableKeys', () => {
  it('keeps each item with its key when one is removed, added or edited', async () => {
    const [a, b, c, edited, added] = [{}, {}, {}, {}, {}];
    const { result, rerender } = await renderHook(({ items }: { items: object[] }) => useStableKeys(items), {
      initialProps: { items: [a, b, c] },
    });
    const [ka, kb, kc] = result.current;
    expect(new Set([ka, kb, kc]).size).toBe(3);

    await rerender({ items: [b, c] });
    expect(result.current).toEqual([kb, kc]);
    await rerender({ items: [edited, c] });
    expect(result.current).toEqual([kb, kc]);
    await rerender({ items: [edited, c, added] });
    expect(result.current.slice(0, 2)).toEqual([kb, kc]);
    expect([ka, kb, kc]).not.toContain(result.current[2]);
  });
});

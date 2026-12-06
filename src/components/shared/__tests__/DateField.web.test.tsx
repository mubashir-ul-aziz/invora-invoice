import { render } from '@testing-library/react-native';
import React from 'react';
import { Platform } from 'react-native';

import { DateField } from '../DateField';

type Host = { type: string; props: Record<string, any>; children?: (Host | string)[] | null };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function findHost(node: any, type: string): Host | null {
  if (!node || typeof node === 'string') return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findHost(child, type);
      if (found) return found;
    }
    return null;
  }
  if (node.type === type) return node as Host;
  return findHost(node.children ?? null, type);
}

/** M-18 — on web the native picker doesn't run, so DateField renders the browser's own date input. */
describe('DateField on web (M-18)', () => {
  const originalOS = Platform.OS;
  beforeAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'web' });
  });
  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
  });

  it('renders an <input type="date"> with the value and min/max bounds, and passes picked dates through', async () => {
    const onChange = jest.fn();
    const view = await render(
      <DateField
        label="Due date"
        value="2026-12-20"
        onChange={onChange}
        minimumDate={new Date(2026, 11, 1)}
        maximumDate={null}
        testID="due"
      />,
    );
    const input = findHost(view.toJSON(), 'input');
    expect(input).toBeTruthy();
    expect(input!.props.type).toBe('date');
    expect(input!.props.value).toBe('2026-12-20');
    expect(input!.props.min).toBe('2026-12-01');
    expect(input!.props.max).toBeUndefined();
    input!.props.onChange({ target: { value: '2026-12-24' } });
    expect(onChange).toHaveBeenCalledWith('2026-12-24');
  });
});

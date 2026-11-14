import { render } from '@testing-library/react-native';
import React from 'react';
import { StyleSheet } from 'react-native';

import { FormField } from '@/components/businessCard/FormField';
import { FilterChip } from '@/components/shared/FilterChips';

import { darkColors, lightColors, type ThemeColors } from '../colors';

/** WCAG 2.x relative luminance / contrast ratio for `#RRGGBB` colours. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const AA_TEXT = 4.5;
const THEMES: [string, ThemeColors][] = [
  ['light', lightColors],
  ['dark', darkColors],
];

/** Low text contrast — QA measured placeholders and filter counts at 1.61:1. */
describe('text contrast (WCAG AA 4.5:1)', () => {
  describe.each(THEMES)('%s theme', (_name, colors) => {
    it.each(['text', 'textMuted', 'placeholderText', 'danger'] as const)(
      '%s is readable on surface, background and surfaceAlt',
      (token) => {
        for (const bg of [colors.surface, colors.background, colors.surfaceAlt]) {
          expect(contrast(colors[token], bg)).toBeGreaterThanOrEqual(AA_TEXT);
        }
      },
    );

    it('placeholder text stays lighter than entered text', () => {
      expect(contrast(colors.placeholderText, colors.surface)).toBeLessThan(contrast(colors.text, colors.surface));
    });
  });

  it('the old placeholder token is decorative-only (it fails for text)', () => {
    expect(contrast(lightColors.placeholder, lightColors.surface)).toBeLessThan(AA_TEXT);
  });
});

describe('components use readable text tokens', () => {
  it('inputs use placeholderText for their placeholder', async () => {
    const view = await render(<FormField label="Name" value="" placeholder="e.g. Acme" onChangeText={jest.fn()} testID="field" />);
    expect(view.getByTestId('field').props.placeholderTextColor).toBe(lightColors.placeholderText);
  });

  it('filter counts use textMuted, and the active count is fully opaque', async () => {
    const idle = await render(<FilterChip label="Overdue" count={1} active={false} onPress={jest.fn()} />);
    const idleCount = StyleSheet.flatten(idle.getByText('(1)').props.style);
    expect(idleCount.color).toBe(lightColors.textMuted);
    idle.unmount();

    const active = await render(<FilterChip label="Overdue" count={1} active onPress={jest.fn()} />);
    const activeCount = StyleSheet.flatten(active.getByText('(1)').props.style);
    expect(activeCount.color).toBe(lightColors.primaryText);
    expect(activeCount.opacity ?? 1).toBe(1);
  });
});

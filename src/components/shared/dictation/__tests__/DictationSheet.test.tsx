import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DictationSheet, formatElapsed, TOO_FAR_MESSAGE } from '../DictationSheet';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function renderSheet(overrides: Partial<React.ComponentProps<typeof DictationSheet>> = {}) {
  const props: React.ComponentProps<typeof DictationSheet> = {
    visible: true,
    state: 'listening',
    transcript: '',
    volumeHistory: [0.2, 0.5, 0.9],
    elapsedMs: 0,
    tooFar: false,
    onCancel: jest.fn(),
    onTogglePause: jest.fn(),
    onConfirm: jest.fn(),
    ...overrides,
  };
  return { props, view: render(<SafeAreaProvider initialMetrics={METRICS}><DictationSheet {...props} /></SafeAreaProvider>) };
}

describe('DictationSheet', () => {
  it('shows "Listening…" until there is a transcript', async () => {
    const { view } = renderSheet();
    expect((await view).getByTestId('dictation-transcript')).toHaveTextContent('Listening…');
  });

  it('shows the too-far warning as an alert', async () => {
    const view = await renderSheet({ tooFar: true }).view;
    const warning = view.getByTestId('dictation-too-far');
    expect(warning).toHaveTextContent(TOO_FAR_MESSAGE);
    expect(warning.props.accessibilityRole).toBe('alert');
  });

  it('shows the frozen time and a Resume button while paused', async () => {
    const view = await renderSheet({ state: 'paused', elapsedMs: 75_400 }).view;
    expect(view.getByTestId('dictation-timer')).toHaveTextContent('01:15');
    expect(view.getByLabelText('Resume dictation')).toBeTruthy();
  });

  it('shows a busy confirm button while finalizing', async () => {
    const view = await renderSheet({ state: 'finalizing' }).view;
    expect(view.getByTestId('dictation-confirm-spinner')).toBeTruthy();
  });

  it('cancels from the backdrop', async () => {
    const { props, view } = renderSheet();
    await fireEvent.press((await view).getByTestId('dictation-backdrop'));
    expect(props.onCancel).toHaveBeenCalled();
  });

  it('formats elapsed time as mm:ss', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(9_999)).toBe('00:09');
    expect(formatElapsed(600_000)).toBe('10:00');
  });
});

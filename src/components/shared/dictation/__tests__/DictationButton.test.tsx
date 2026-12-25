import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Alert, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { emit, recognizer, resetSpeechMock, result } from '@/lib/testing/speechMock';
import { resetDictationSessionFlags } from '@/lib/speech/useDictation';
import { toast } from '@/state/toastStore';

import { appendDictation, DictationButton, EMPTY_DICTATION_MESSAGE } from '../DictationButton';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function renderButton(value: string, onChange = jest.fn(), extra: { maxLength?: number } = {}) {
  return render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <DictationButton value={value} onChange={onChange} {...extra} />
    </SafeAreaProvider>,
  );
}

type View = Awaited<ReturnType<typeof renderButton>>;

async function openSheet(view: View) {
  await fireEvent.press(view.getByTestId('dictation-button'));
  await waitFor(() => expect(view.getByTestId('dictation-sheet')).toBeTruthy());
}

async function say(text: string) {
  await act(async () => {
    emit('result', result(text, true));
  });
}

/** Presses ✓ and lets the recognizer finish. */
async function confirm(view: View) {
  await fireEvent.press(view.getByTestId('dictation-confirm'));
  await act(async () => {
    emit('end', null);
  });
}

describe('DictationButton', () => {
  beforeEach(() => {
    resetSpeechMock();
    resetDictationSessionFlags();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('✓ appends the transcript to an existing value with one space', async () => {
    const onChange = jest.fn();
    const view = await renderButton('Oak table', onChange);
    await openSheet(view);
    await say('with two drawers.');
    expect(view.getByTestId('dictation-transcript')).toHaveTextContent('with two drawers.');

    await confirm(view);

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('Oak table with two drawers.'));
    await waitFor(() => expect(view.queryByTestId('dictation-sheet')).toBeNull());
  });

  it('✓ adds no extra space when the value already ends with whitespace, or is empty', async () => {
    const onChange = jest.fn();
    const view = await renderButton('Oak ', onChange);
    await openSheet(view);
    await say('table');
    await confirm(view);
    await waitFor(() => expect(onChange).toHaveBeenCalledWith('Oak table'));

    const onEmptyChange = jest.fn();
    const empty = await renderButton('', onEmptyChange);
    await openSheet(empty);
    await say('Walnut shelf');
    await confirm(empty);
    await waitFor(() => expect(onEmptyChange).toHaveBeenCalledWith('Walnut shelf'));
  });

  it('✕ discards the dictation and leaves the value unchanged', async () => {
    const onChange = jest.fn();
    const view = await renderButton('Oak table', onChange);
    await openSheet(view);
    await say('should not be inserted');

    await fireEvent.press(view.getByTestId('dictation-cancel'));

    expect(recognizer.abort).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    await waitFor(() => expect(view.queryByTestId('dictation-sheet')).toBeNull());
  });

  it('shows a hint instead of changing the value when nothing was heard', async () => {
    const show = jest.spyOn(toast, 'show');
    const onChange = jest.fn();
    const view = await renderButton('Oak table', onChange);
    await openSheet(view);

    await confirm(view);

    await waitFor(() => expect(show).toHaveBeenCalledWith('info', EMPTY_DICTATION_MESSAGE));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('cuts the text to maxLength and says so', async () => {
    const show = jest.spyOn(toast, 'show');
    const onChange = jest.fn();
    const view = await renderButton('Oak', onChange, { maxLength: 10 });
    await openSheet(view);
    await say('table with drawers');
    await confirm(view);

    await waitFor(() => expect(onChange).toHaveBeenCalledWith('Oak table '));
    expect(show).toHaveBeenCalledWith('info', expect.stringContaining('10 characters'));
  });

  it('pause and resume toggle the recognizer and the button label', async () => {
    const view = await renderButton('');
    await openSheet(view);
    expect(view.getByLabelText('Pause dictation')).toBeTruthy();

    await fireEvent.press(view.getByTestId('dictation-pause'));
    expect(recognizer.stop).toHaveBeenCalled();
    expect(view.getByLabelText('Resume dictation')).toBeTruthy();
    await act(async () => {
      emit('end', null);
    });

    await fireEvent.press(view.getByTestId('dictation-pause'));
    await waitFor(() => expect(recognizer.start).toHaveBeenCalledTimes(2));
    expect(view.getByLabelText('Pause dictation')).toBeTruthy();
  });

  it('shows the English hint, timer and level bars while listening', async () => {
    const view = await renderButton('');
    await openSheet(view);
    expect(view.getByText('Hold your phone close and speak in English.')).toBeTruthy();
    expect(view.queryByTestId('dictation-too-far')).toBeNull();
    expect(view.getByTestId('dictation-timer')).toHaveTextContent('00:00');
    expect(view.getByTestId('dictation-bars')).toBeTruthy();
  });

  it('does not open the sheet and offers Settings when permission is denied', async () => {
    recognizer.requestPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied', canAskAgain: false, expires: 'never' });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const view = await renderButton('');

    await fireEvent.press(view.getByTestId('dictation-button'));

    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls[0][2] ?? [];
    expect(buttons.map((button) => button.text)).toContain('Open Settings');
    await waitFor(() => expect(view.queryByTestId('dictation-sheet')).toBeNull());
    expect(recognizer.start).not.toHaveBeenCalled();
  });

  it('is hidden on web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const view = await renderButton('');
    expect(view.queryByTestId('dictation-button')).toBeNull();
  });

  it('is hidden when the device has no speech recognizer', async () => {
    recognizer.isRecognitionAvailable.mockReturnValue(false);
    const view = await renderButton('');
    expect(view.queryByTestId('dictation-button')).toBeNull();
  });
});

describe('appendDictation', () => {
  it.each([
    ['', 'Hello', 'Hello'],
    ['Oak', 'table', 'Oak table'],
    ['Oak ', 'table', 'Oak table'],
    ['Line one\n', 'line two', 'Line one\nline two'],
  ])('%j + %j → %j', (value, dictated, expected) => {
    expect(appendDictation(value, dictated)).toEqual({ text: expected, truncated: false });
  });

  it('never cuts into what was already typed', () => {
    expect(appendDictation('Full', 'more', 4)).toEqual({ text: 'Full', truncated: true });
  });
});

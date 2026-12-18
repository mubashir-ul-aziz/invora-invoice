import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import React, { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { emit, resetSpeechMock, result } from '@/lib/testing/speechMock';
import { resetDictationSessionFlags } from '@/lib/speech/useDictation';

import { DictatableFormField } from '../DictatableFormField';

const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };

function Harness({ initial = '', maxLength }: { initial?: string; maxLength?: number }) {
  const [value, setValue] = useState(initial);
  return (
    <SafeAreaProvider initialMetrics={METRICS}>
      <DictatableFormField label="Internal Notes" value={value} onChangeText={setValue} maxLength={maxLength} testID="field-notes" multiline />
    </SafeAreaProvider>
  );
}

async function dictate(view: ReturnType<typeof render>, text: string) {
  await fireEvent.press(view.getByTestId('field-notes-dictate'));
  await waitFor(() => expect(view.getByTestId('dictation-sheet')).toBeTruthy());
  await act(async () => {
    emit('result', result(text, true));
  });
  await fireEvent.press(view.getByTestId('dictation-confirm'));
  await act(async () => {
    emit('end', null);
  });
}

describe('DictatableFormField', () => {
  beforeEach(() => {
    resetSpeechMock();
    resetDictationSessionFlags();
  });

  it('shows the label with a mic named after the field, and the input keeps its spoken name', async () => {
    const view = await render(<Harness />);
    expect(view.getByText('Internal Notes', { includeHiddenElements: true })).toBeTruthy();
    expect(view.getByLabelText('Dictate Internal Notes')).toBeTruthy();
    expect(view.getByTestId('field-notes').props.accessibilityLabel).toBe('Internal Notes');
  });

  it('appends dictated text to what was typed', async () => {
    const view = await render(<Harness initial="Paid by" />);
    await dictate(view, 'bank transfer');
    await waitFor(() => expect(view.getByTestId('field-notes').props.value).toBe('Paid by bank transfer'));
  });

  it('caps dictated text at maxLength', async () => {
    const view = await render(<Harness initial="Note" maxLength={10} />);
    await dictate(view, 'far too long to fit');
    await waitFor(() => expect(view.getByTestId('field-notes').props.value).toBe('Note far t'));
  });
});

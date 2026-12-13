import { act, renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import {
  CLOSE_VOICE_MIN_LEVEL,
  SILENCE_AUTO_STOP_MS,
  SILENCE_LEVEL,
  TICK_MS,
  TOO_FAR_GRACE_MS,
  VOLUME_RAW_MAX,
} from '../dictationConfig';
import { resetDictationSessionFlags, useDictation } from '../useDictation';
import { emit, recognizer, resetSpeechMock, result } from '@/lib/testing/speechMock';

/** A raw volume that is clearly speech but quieter than "close to the phone". */
const QUIET_RAW = ((SILENCE_LEVEL + CLOSE_VOICE_MIN_LEVEL) / 2) * VOLUME_RAW_MAX;
/** A raw volume comfortably above the close-voice threshold. */
const LOUD_RAW = Math.min(1, CLOSE_VOICE_MIN_LEVEL + 0.2) * VOLUME_RAW_MAX;

async function renderDictation() {
  return renderHook(() => useDictation());
}

type Hook = Awaited<ReturnType<typeof renderDictation>>['result'];

async function startListening(hook: Hook) {
  await act(async () => {
    expect(await hook.current.start()).toBe('started');
  });
}

async function emitEvent(name: string, payload: unknown) {
  await act(async () => {
    emit(name, payload);
  });
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

/** Confirms, lets the recognizer deliver `end`, and returns the confirmed text. */
async function confirmWithEnd(hook: Hook): Promise<string> {
  let text = '';
  await act(async () => {
    const pending = hook.current.confirm();
    emit('end', null);
    text = await pending;
  });
  return text;
}

describe('useDictation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetSpeechMock();
    resetDictationSessionFlags();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts an English, interim, continuous session and returns the final text on confirm', async () => {
    const { result: hook } = await renderDictation();
    await startListening(hook);

    expect(hook.current.state).toBe('listening');
    expect(recognizer.start).toHaveBeenCalledWith(
      expect.objectContaining({
        lang: expect.stringMatching(/^en-/),
        interimResults: true,
        continuous: true,
        addsPunctuation: true,
        volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      }),
    );
    // No on-device support in the mock → the OS default recognizer, without the on-device flag.
    expect(recognizer.start.mock.calls[0][0]).not.toHaveProperty('requiresOnDeviceRecognition');

    await emitEvent('result', result('red oak', false));
    expect(hook.current.transcript).toBe('red oak');
    await emitEvent('result', result('Red oak table.', true));
    expect(hook.current.transcript).toBe('Red oak table.');

    const text = await confirmWithEnd(hook);
    expect(text).toBe('Red oak table.');
    expect(recognizer.stop).toHaveBeenCalled();
    expect(hook.current.state).toBe('idle');
    expect(hook.current.transcript).toBe('');
  });

  it('uses on-device recognition (and iOS voice processing) when supported', async () => {
    recognizer.supportsOnDeviceRecognition.mockReturnValue(true);
    const { result: hook } = await renderDictation();
    await startListening(hook);

    expect(recognizer.start).toHaveBeenCalledWith(
      expect.objectContaining({ requiresOnDeviceRecognition: true, iosVoiceProcessingEnabled: true }),
    );
  });

  it('falls back to the default recognizer when on-device recognition fails before any result', async () => {
    recognizer.supportsOnDeviceRecognition.mockReturnValue(true);
    const { result: hook } = await renderDictation();
    await startListening(hook);

    await emitEvent('error', { error: 'language-not-supported', message: '' });
    await emitEvent('end', null);

    expect(recognizer.start).toHaveBeenCalledTimes(2);
    expect(recognizer.start.mock.calls[1][0]).not.toHaveProperty('requiresOnDeviceRecognition');
    expect(hook.current.state).toBe('listening');
    expect(hook.current.error).toBeNull();
  });

  it('on Android, offers the offline English model download once and uses the default recognizer meanwhile', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    recognizer.supportsOnDeviceRecognition.mockReturnValue(true);
    const { result: hook } = await renderDictation();
    await startListening(hook);

    expect(recognizer.androidTriggerOfflineModelDownload).toHaveBeenCalledTimes(1);
    expect(recognizer.start.mock.calls[0][0]).not.toHaveProperty('requiresOnDeviceRecognition');
    expect(recognizer.start.mock.calls[0][0]).not.toHaveProperty('iosVoiceProcessingEnabled');
    expect(hook.current.notice).toMatch(/offline English/i);

    await act(async () => {
      hook.current.cancel();
    });
    await startListening(hook);
    expect(recognizer.androidTriggerOfflineModelDownload).toHaveBeenCalledTimes(1);
  });

  it('on Android, recognizes on-device when an English model is installed', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    recognizer.supportsOnDeviceRecognition.mockReturnValue(true);
    recognizer.getSupportedLocales.mockResolvedValue({ locales: ['en-US', 'fr-FR'], installedLocales: ['en-US'] });
    const { result: hook } = await renderDictation();
    await startListening(hook);

    expect(recognizer.androidTriggerOfflineModelDownload).not.toHaveBeenCalled();
    expect(recognizer.start).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-US', requiresOnDeviceRecognition: true }));
  });

  it('cancel aborts and discards everything', async () => {
    const { result: hook } = await renderDictation();
    await startListening(hook);
    await emitEvent('result', result('Keep this?', true));

    await act(async () => {
      hook.current.cancel();
    });

    expect(recognizer.abort).toHaveBeenCalled();
    expect(hook.current.state).toBe('idle');
    expect(hook.current.transcript).toBe('');
    let text = 'not called';
    await act(async () => {
      text = await hook.current.confirm();
    });
    expect(text).toBe('');
  });

  it('pause keeps the text and freezes the timer; resume appends new results', async () => {
    const { result: hook } = await renderDictation();
    await startListening(hook);
    await emitEvent('result', result('First part.', true));
    await advance(1000);
    expect(hook.current.elapsedMs).toBeGreaterThanOrEqual(800);

    await act(async () => {
      hook.current.pause();
    });
    expect(hook.current.state).toBe('paused');
    expect(recognizer.stop).toHaveBeenCalledTimes(1);
    await emitEvent('end', null);

    const frozen = hook.current.elapsedMs;
    await advance(5000);
    expect(hook.current.elapsedMs).toBe(frozen);
    expect(hook.current.transcript).toBe('First part.');

    await act(async () => {
      await hook.current.resume();
    });
    expect(hook.current.state).toBe('listening');
    expect(recognizer.start).toHaveBeenCalledTimes(2);
    await emitEvent('result', result('Second part.', true));
    expect(hook.current.transcript).toBe('First part. Second part.');

    expect(await confirmWithEnd(hook)).toBe('First part. Second part.');
  });

  it('keeps the last interim text when the recognizer ends without a final result', async () => {
    const { result: hook } = await renderDictation();
    await startListening(hook);
    await emitEvent('result', result('half a sentence', false));
    expect(await confirmWithEnd(hook)).toBe('half a sentence');
  });

  it('auto-stops (paused, sheet stays) after a short silence once speech was heard', async () => {
    const { result: hook } = await renderDictation();
    await startListening(hook);
    await emitEvent('result', result('hello', false));

    await advance(SILENCE_AUTO_STOP_MS + TICK_MS * 2);

    expect(hook.current.state).toBe('paused');
    expect(recognizer.stop).toHaveBeenCalled();
    expect(hook.current.transcript).toBe('hello');
  });

  it('reports a denied permission as an error without starting the recognizer', async () => {
    recognizer.requestPermissionsAsync.mockResolvedValue({ granted: false, status: 'denied', canAskAgain: false, expires: 'never' });
    const { result: hook } = await renderDictation();

    let outcome = '';
    await act(async () => {
      outcome = await hook.current.start();
    });

    expect(outcome).toBe('permission-denied');
    expect(hook.current.state).toBe('error');
    expect(hook.current.error?.code).toBe('permission-denied');
    expect(recognizer.start).not.toHaveBeenCalled();
  });

  it('turns the too-far warning on for sustained quiet speech and off when the voice is loud again', async () => {
    const { result: hook } = await renderDictation();
    await startListening(hook);

    // Quiet speech, just under the grace period: no warning yet.
    for (let elapsed = 0; elapsed < TOO_FAR_GRACE_MS; elapsed += 100) {
      await emitEvent('volumechange', { value: QUIET_RAW });
      await advance(100);
    }
    expect(hook.current.tooFar).toBe(false);

    // Still quiet past the grace period: warning on.
    await advance(100);
    await emitEvent('volumechange', { value: QUIET_RAW });
    await emitEvent('volumechange', { value: QUIET_RAW });
    expect(hook.current.tooFar).toBe(true);
    expect(hook.current.volumeHistory[hook.current.volumeHistory.length - 1]).toBeCloseTo(QUIET_RAW / VOLUME_RAW_MAX);

    // Loud again: cleared at once.
    await emitEvent('volumechange', { value: LOUD_RAW });
    expect(hook.current.tooFar).toBe(false);
  });

  it('aborts the recognizer on unmount', async () => {
    const { result: hook, unmount } = await renderDictation();
    await startListening(hook);
    await act(async () => {
      unmount();
    });
    expect(recognizer.abort).toHaveBeenCalled();
  });
});

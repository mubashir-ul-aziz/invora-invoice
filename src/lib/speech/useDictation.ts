import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
  type ExpoSpeechRecognitionErrorCode,
  type ExpoSpeechRecognitionOptions,
} from 'expo-speech-recognition';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import {
  DEFAULT_DICTATION_LANGUAGE,
  FINALIZE_TIMEOUT_MS,
  NO_SPEECH_AUTO_STOP_MS,
  RESTART_WAIT_MS,
  SILENCE_AUTO_STOP_MS,
  SILENCE_LEVEL,
  TICK_MS,
  VOLUME_EVENT_INTERVAL_MS,
  VOLUME_HISTORY_LENGTH,
} from './dictationConfig';
import { getDeviceLocale, resolveDictationLanguage } from './dictationLanguage';
import { INITIAL_LOUDNESS, normaliseVolume, trackLoudness, type LoudnessState } from './loudness';

export type DictationState = 'idle' | 'requesting' | 'listening' | 'paused' | 'finalizing' | 'error';

export interface DictationError {
  code: 'permission-denied' | 'recognizer';
  message: string;
}

export type DictationStartResult = 'started' | 'permission-denied' | 'failed';

export interface UseDictation {
  state: DictationState;
  /** Committed final text plus the current interim text. */
  transcript: string;
  /** The last VOLUME_HISTORY_LENGTH normalised (0–1) input levels, newest last. */
  volumeHistory: number[];
  /** Listening time; frozen while paused. */
  elapsedMs: number;
  /** The voice is audible but too quiet — the speaker is probably too far from the phone. */
  tooFar: boolean;
  error: DictationError | null;
  /** One-off information for the user (e.g. the offline English model is downloading). */
  notice: string | null;
  start: () => Promise<DictationStartResult>;
  pause: () => void;
  resume: () => Promise<void>;
  /** Stops, waits briefly for the last final result, and returns the trimmed transcript. Resets to idle. */
  confirm: () => Promise<string>;
  /** Aborts and discards everything. Resets to idle. */
  cancel: () => void;
}

interface Engine {
  lang: string;
  onDevice: boolean;
}

/** Errors worth retrying once with a more permissive recognizer (default service / en-US) when nothing was heard yet. */
const RETRYABLE_CODES = new Set<ExpoSpeechRecognitionErrorCode>([
  'language-not-supported',
  'service-not-allowed',
  'network',
  'client',
  'unknown',
]);

/** The recognizer gave up because nobody spoke — treated like an auto-stop, not an error. */
const NO_SPEECH_CODES = new Set<ExpoSpeechRecognitionErrorCode>(['no-speech', 'speech-timeout']);

const PERMISSION_DENIED_MESSAGE = 'Microphone access is off. Turn it on in Settings to dictate.';

/** The Android offline-model download is offered once per app run. */
let offlineDownloadTriggered = false;

/** Test-only: lets each test start with the offline-model download not yet offered. */
export function resetDictationSessionFlags() {
  offlineDownloadTriggered = false;
}

const emptyHistory = () => new Array<number>(VOLUME_HISTORY_LENGTH).fill(0);

function joinText(a: string, b: string): string {
  const left = a.trim();
  const right = b.trim();
  if (!left) {
    return right;
  }
  return right ? `${left} ${right}` : left;
}

/** Whether dictation can be offered at all: never on web (the web Speech API sends audio to a server), and only when the OS has a recognizer. */
export function isDictationSupported(): boolean {
  if (Platform.OS === 'web') {
    return false;
  }
  try {
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false;
  }
}

function recognizerErrorMessage(code: ExpoSpeechRecognitionErrorCode): string {
  switch (code) {
    case 'not-allowed':
      return PERMISSION_DENIED_MESSAGE;
    case 'network':
      return 'Speech recognition needs a connection on this device. Check your connection and try again.';
    case 'language-not-supported':
      return 'English speech recognition isn’t available on this device.';
    case 'audio-capture':
      return 'The microphone couldn’t be used. Close other apps using it and try again.';
    case 'interrupted':
      return 'Listening was interrupted. Tap the mic to continue.';
    case 'busy':
      return 'Speech recognition is busy. Try again in a moment.';
    default:
      return 'Speech recognition stopped unexpectedly. Try again.';
  }
}

/**
 * Prefer on-device recognition (private, works offline). On Android the
 * English model must be installed first: if it's missing, offer the download
 * once and use the OS's default recognizer meanwhile. Without on-device
 * support, always fall back to the default recognizer.
 */
async function resolveEngines(lang: string): Promise<{ engines: Engine[]; notice: string | null }> {
  const fallbacks = (onDeviceFirst: boolean): Engine[] => {
    const list: Engine[] = onDeviceFirst ? [{ lang, onDevice: false }] : [];
    if (lang !== DEFAULT_DICTATION_LANGUAGE) {
      list.push({ lang: DEFAULT_DICTATION_LANGUAGE, onDevice: false });
    }
    return list;
  };

  let supportsOnDevice = false;
  try {
    supportsOnDevice = ExpoSpeechRecognitionModule.supportsOnDeviceRecognition();
  } catch {
    supportsOnDevice = false;
  }
  if (!supportsOnDevice) {
    return { engines: [{ lang, onDevice: false }, ...fallbacks(false)], notice: null };
  }
  if (Platform.OS !== 'android') {
    return { engines: [{ lang, onDevice: true }, ...fallbacks(true)], notice: null };
  }

  try {
    const { installedLocales } = await ExpoSpeechRecognitionModule.getSupportedLocales({});
    const installed = installedLocales.map((locale) => locale.replace(/_/g, '-'));
    const exact = installed.find((locale) => locale.toLowerCase() === lang.toLowerCase());
    const anyEnglish = installed.find((locale) => locale.toLowerCase().startsWith('en'));
    const onDeviceLang = exact ?? anyEnglish;
    if (onDeviceLang) {
      return { engines: [{ lang: onDeviceLang, onDevice: true }, ...fallbacks(true)], notice: null };
    }
  } catch {
    return { engines: [{ lang, onDevice: false }, ...fallbacks(false)], notice: null };
  }

  if (offlineDownloadTriggered) {
    return { engines: [{ lang, onDevice: false }, ...fallbacks(false)], notice: null };
  }
  offlineDownloadTriggered = true;
  try {
    const { status } = await ExpoSpeechRecognitionModule.androidTriggerOfflineModelDownload({ locale: lang });
    if (status === 'download_success') {
      return { engines: [{ lang, onDevice: true }, ...fallbacks(true)], notice: null };
    }
    const notice =
      status === 'opened_dialog'
        ? 'Follow the prompt to download offline English speech. Using the standard recognizer for now.'
        : 'Offline English speech is downloading. Using the standard recognizer for now.';
    return { engines: [{ lang, onDevice: false }, ...fallbacks(false)], notice };
  } catch {
    return { engines: [{ lang, onDevice: false }, ...fallbacks(false)], notice: null };
  }
}

/**
 * Native speech-to-text dictation with no UI (see `DictationSheet` /
 * `DictationButton`). Uses only the OS recognizer through
 * expo-speech-recognition — always English, transcribed, never translated.
 *
 * Pause stops the recognizer but keeps the committed text and freezes the
 * timer; Resume starts a new recognizer session whose final results are
 * appended. Listening also auto-stops (→ paused) after a short silence.
 */
export function useDictation(): UseDictation {
  const [state, setStateValue] = useState<DictationState>('idle');
  const [transcript, setTranscript] = useState('');
  const [volumeHistory, setVolumeHistory] = useState<number[]>(emptyHistory);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [tooFar, setTooFar] = useState(false);
  const [error, setError] = useState<DictationError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stateRef = useRef<DictationState>('idle');
  const committedRef = useRef('');
  const interimRef = useRef('');
  const enginesRef = useRef<Engine[]>([]);
  const retryPendingRef = useRef(false);
  const runningRef = useRef(false);
  const endWaitersRef = useRef<(() => void)[]>([]);
  const accumulatedMsRef = useRef(0);
  const segmentStartRef = useRef<number | null>(null);
  const lastVoiceAtRef = useRef(0);
  const heardSpeechRef = useRef(false);
  const gotResultRef = useRef(false);
  const loudnessRef = useRef<LoudnessState>(INITIAL_LOUDNESS);
  const mountedRef = useRef(true);

  /** Reads the live state after an `await` (a plain `stateRef.current` read gets narrowed by TypeScript). */
  const readState = (): DictationState => stateRef.current;

  const setState = useCallback((next: DictationState) => {
    stateRef.current = next;
    setStateValue(next);
  }, []);

  const syncTranscript = useCallback(() => {
    setTranscript(joinText(committedRef.current, interimRef.current));
  }, []);

  const setLoudness = useCallback((next: LoudnessState) => {
    loudnessRef.current = next;
    setTooFar(next.tooFar);
  }, []);

  /** Adds the running segment's time to the total and stops the clock. */
  const freezeClock = useCallback(() => {
    if (segmentStartRef.current !== null) {
      accumulatedMsRef.current += Date.now() - segmentStartRef.current;
      segmentStartRef.current = null;
    }
    setElapsedMs(accumulatedMsRef.current);
  }, []);

  const resolveEndWaiters = useCallback(() => {
    const waiters = endWaitersRef.current;
    endWaitersRef.current = [];
    waiters.forEach((resolve) => resolve());
  }, []);

  const waitForEnd = useCallback((timeoutMs: number) => {
    if (!runningRef.current) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      endWaitersRef.current.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }, []);

  const startNative = useCallback((engine: Engine) => {
    const options: ExpoSpeechRecognitionOptions = {
      lang: engine.lang,
      interimResults: true,
      continuous: true,
      addsPunctuation: true,
      ...(engine.onDevice ? { requiresOnDeviceRecognition: true } : {}),
      volumeChangeEventOptions: { enabled: true, intervalMillis: VOLUME_EVENT_INTERVAL_MS },
      // iOS noise suppression / echo cancellation on the microphone input.
      ...(Platform.OS === 'ios' ? { iosVoiceProcessingEnabled: true } : {}),
    };
    const now = Date.now();
    runningRef.current = true;
    gotResultRef.current = false;
    heardSpeechRef.current = false;
    lastVoiceAtRef.current = now;
    segmentStartRef.current = now;
    try {
      ExpoSpeechRecognitionModule.start(options);
    } catch {
      runningRef.current = false;
      segmentStartRef.current = null;
      setError({ code: 'recognizer', message: recognizerErrorMessage('unknown') });
      setState('error');
    }
  }, [setState]);

  /** Recognizer stopped by itself (silence, end of utterance): keep the sheet open, paused. */
  const enterPaused = useCallback(() => {
    freezeClock();
    setLoudness(INITIAL_LOUDNESS);
    setState('paused');
  }, [freezeClock, setLoudness, setState]);

  const reset = useCallback(() => {
    committedRef.current = '';
    interimRef.current = '';
    enginesRef.current = [];
    retryPendingRef.current = false;
    accumulatedMsRef.current = 0;
    segmentStartRef.current = null;
    heardSpeechRef.current = false;
    loudnessRef.current = INITIAL_LOUDNESS;
    if (!mountedRef.current) {
      return;
    }
    setTranscript('');
    setVolumeHistory(emptyHistory());
    setElapsedMs(0);
    setTooFar(false);
    setError(null);
    setNotice(null);
    setState('idle');
  }, [setState]);

  useSpeechRecognitionEvent('result', (event) => {
    const current = stateRef.current;
    if (current === 'idle' || current === 'requesting') {
      return;
    }
    const text = event.results[0]?.transcript ?? '';
    gotResultRef.current = true;
    if (text.trim()) {
      heardSpeechRef.current = true;
      lastVoiceAtRef.current = Date.now();
    }
    if (event.isFinal) {
      committedRef.current = joinText(committedRef.current, text);
      interimRef.current = '';
    } else {
      interimRef.current = text;
    }
    syncTranscript();
  });

  useSpeechRecognitionEvent('volumechange', (event) => {
    if (stateRef.current !== 'listening') {
      return;
    }
    const level = normaliseVolume(event.value);
    const now = Date.now();
    if (level > SILENCE_LEVEL) {
      heardSpeechRef.current = true;
      lastVoiceAtRef.current = now;
    }
    setVolumeHistory((prev) => [...prev.slice(-(VOLUME_HISTORY_LENGTH - 1)), level]);
    const next = trackLoudness(loudnessRef.current, level, now);
    if (next !== loudnessRef.current) {
      setLoudness(next);
    }
  });

  useSpeechRecognitionEvent('error', (event) => {
    const current = stateRef.current;
    if (event.error === 'aborted' || current === 'idle' || current === 'finalizing') {
      return;
    }
    if (!gotResultRef.current && RETRYABLE_CODES.has(event.error) && enginesRef.current.length > 1) {
      // Retried from the `end` event, which always follows an error.
      enginesRef.current = enginesRef.current.slice(1);
      retryPendingRef.current = true;
      return;
    }
    if (NO_SPEECH_CODES.has(event.error)) {
      return; // `end` follows → paused.
    }
    freezeClock();
    setLoudness(INITIAL_LOUDNESS);
    setError({
      code: event.error === 'not-allowed' ? 'permission-denied' : 'recognizer',
      message: recognizerErrorMessage(event.error),
    });
    setState('error');
  });

  useSpeechRecognitionEvent('end', () => {
    runningRef.current = false;
    // A session that ended without a final result keeps its last interim text.
    if (interimRef.current.trim()) {
      committedRef.current = joinText(committedRef.current, interimRef.current);
      interimRef.current = '';
      if (stateRef.current !== 'idle') {
        syncTranscript();
      }
    }
    resolveEndWaiters();
    if (retryPendingRef.current) {
      retryPendingRef.current = false;
      if (stateRef.current === 'listening' && enginesRef.current[0]) {
        startNative(enginesRef.current[0]);
        return;
      }
    }
    if (stateRef.current === 'listening') {
      enterPaused();
    }
  });

  // Elapsed timer + silence auto-stop while listening.
  useEffect(() => {
    if (state !== 'listening') {
      return;
    }
    const interval = setInterval(() => {
      const now = Date.now();
      const segmentStart = segmentStartRef.current;
      if (segmentStart === null) {
        return;
      }
      setElapsedMs(accumulatedMsRef.current + (now - segmentStart));
      const limit = heardSpeechRef.current ? SILENCE_AUTO_STOP_MS : NO_SPEECH_AUTO_STOP_MS;
      if (runningRef.current && now - lastVoiceAtRef.current > limit) {
        enterPaused();
        ExpoSpeechRecognitionModule.stop();
      }
    }, TICK_MS);
    return () => clearInterval(interval);
  }, [state, enterPaused]);

  // Always release the microphone when the owner unmounts.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stateRef.current = 'idle';
      if (runningRef.current) {
        runningRef.current = false;
        ExpoSpeechRecognitionModule.abort();
      }
      resolveEndWaiters();
    };
  }, [resolveEndWaiters]);

  const start = useCallback(async (): Promise<DictationStartResult> => {
    if (stateRef.current !== 'idle' && stateRef.current !== 'error') {
      return 'failed';
    }
    reset();
    setState('requesting');

    let granted = false;
    try {
      granted = (await ExpoSpeechRecognitionModule.requestPermissionsAsync()).granted;
    } catch {
      granted = false;
    }
    if (!mountedRef.current || readState() !== 'requesting') {
      return 'failed';
    }
    if (!granted) {
      setError({ code: 'permission-denied', message: PERMISSION_DENIED_MESSAGE });
      setState('error');
      return 'permission-denied';
    }

    const { engines, notice: engineNotice } = await resolveEngines(resolveDictationLanguage(getDeviceLocale()));
    if (!mountedRef.current || readState() !== 'requesting') {
      return 'failed';
    }
    enginesRef.current = engines;
    setNotice(engineNotice);
    setState('listening');
    startNative(engines[0]);
    return readState() === 'listening' ? 'started' : 'failed';
  }, [reset, setState, startNative]);

  const pause = useCallback(() => {
    if (stateRef.current !== 'listening') {
      return;
    }
    enterPaused();
    if (runningRef.current) {
      ExpoSpeechRecognitionModule.stop();
    }
  }, [enterPaused]);

  const resume = useCallback(async () => {
    if (stateRef.current !== 'paused') {
      return;
    }
    setError(null);
    setState('listening');
    if (runningRef.current) {
      await waitForEnd(RESTART_WAIT_MS);
      if (runningRef.current) {
        runningRef.current = false;
        ExpoSpeechRecognitionModule.abort();
      }
    }
    if (readState() === 'listening' && enginesRef.current[0]) {
      startNative(enginesRef.current[0]);
    }
  }, [setState, startNative, waitForEnd]);

  const confirm = useCallback(async (): Promise<string> => {
    if (stateRef.current === 'idle' || stateRef.current === 'finalizing') {
      return '';
    }
    freezeClock();
    setState('finalizing');
    if (runningRef.current) {
      ExpoSpeechRecognitionModule.stop();
      await waitForEnd(FINALIZE_TIMEOUT_MS);
      if (runningRef.current) {
        runningRef.current = false;
        ExpoSpeechRecognitionModule.abort();
      }
    }
    const text = joinText(committedRef.current, interimRef.current);
    reset();
    return text;
  }, [freezeClock, reset, setState, waitForEnd]);

  const cancel = useCallback(() => {
    if (runningRef.current) {
      runningRef.current = false;
      ExpoSpeechRecognitionModule.abort();
    }
    resolveEndWaiters();
    reset();
  }, [reset, resolveEndWaiters]);

  return { state, transcript, volumeHistory, elapsedMs, tooFar, error, notice, start, pause, resume, confirm, cancel };
}

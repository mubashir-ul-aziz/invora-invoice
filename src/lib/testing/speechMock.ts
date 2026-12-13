/** Typed handle on the `expo-speech-recognition` mock from jest.setup.js. */
export interface SpeechMock {
  ExpoSpeechRecognitionModule: {
    start: jest.Mock;
    stop: jest.Mock;
    abort: jest.Mock;
    requestPermissionsAsync: jest.Mock;
    getPermissionsAsync: jest.Mock;
    isRecognitionAvailable: jest.Mock;
    supportsOnDeviceRecognition: jest.Mock;
    getSupportedLocales: jest.Mock;
    androidTriggerOfflineModelDownload: jest.Mock;
  };
  __emit: (eventName: string, payload: unknown) => void;
}

export const speech = jest.requireMock('expo-speech-recognition') as SpeechMock;
export const recognizer = speech.ExpoSpeechRecognitionModule;
export const emit = speech.__emit;

const GRANTED = { granted: true, status: 'granted', canAskAgain: true, expires: 'never' };

/** Puts every mocked recognizer method back to "permission granted, recognizer available, no on-device support". */
export function resetSpeechMock() {
  Object.values(recognizer).forEach((fn) => fn.mockReset());
  recognizer.requestPermissionsAsync.mockResolvedValue(GRANTED);
  recognizer.getPermissionsAsync.mockResolvedValue(GRANTED);
  recognizer.isRecognitionAvailable.mockReturnValue(true);
  recognizer.supportsOnDeviceRecognition.mockReturnValue(false);
  recognizer.getSupportedLocales.mockResolvedValue({ locales: [], installedLocales: [] });
  recognizer.androidTriggerOfflineModelDownload.mockResolvedValue({ status: 'download_scheduled', message: '' });
}

export function result(transcript: string, isFinal: boolean) {
  return { isFinal, results: [{ transcript, confidence: 1, segments: [] }] };
}

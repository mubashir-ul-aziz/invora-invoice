// Native keyboard handling (react-native-keyboard-controller) has no native side
// under Jest; its official mock renders plain views/scroll views instead.
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));

// expo-speech-recognition is a native module (the OS speech recognizer). Under Jest
// it is a controllable fake: methods are jest.fn()s with "granted / available"
// defaults, and tests drive recognizer events through `__emit(eventName, payload)`.
jest.mock('expo-speech-recognition', () => {
  const React = require('react');
  const listeners = new Map();
  const ExpoSpeechRecognitionModule = {
    start: jest.fn(),
    stop: jest.fn(),
    abort: jest.fn(),
    requestPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true, expires: 'never' })),
    getPermissionsAsync: jest.fn(async () => ({ granted: true, status: 'granted', canAskAgain: true, expires: 'never' })),
    isRecognitionAvailable: jest.fn(() => true),
    supportsOnDeviceRecognition: jest.fn(() => false),
    getSupportedLocales: jest.fn(async () => ({ locales: [], installedLocales: [] })),
    androidTriggerOfflineModelDownload: jest.fn(async () => ({ status: 'download_scheduled', message: '' })),
  };
  function useSpeechRecognitionEvent(eventName, listener) {
    const latest = React.useRef(listener);
    latest.current = listener;
    React.useEffect(() => {
      const handler = (payload) => latest.current(payload);
      if (!listeners.has(eventName)) {
        listeners.set(eventName, new Set());
      }
      listeners.get(eventName).add(handler);
      return () => listeners.get(eventName).delete(handler);
    }, [eventName]);
  }
  function __emit(eventName, payload) {
    Array.from(listeners.get(eventName) ?? []).forEach((handler) => handler(payload));
  }
  return { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent, __emit };
});

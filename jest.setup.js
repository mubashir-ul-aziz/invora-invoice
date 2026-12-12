// Native keyboard handling (react-native-keyboard-controller) has no native side
// under Jest; its official mock renders plain views/scroll views instead.
jest.mock('react-native-keyboard-controller', () => require('react-native-keyboard-controller/jest'));

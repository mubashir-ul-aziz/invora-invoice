module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Reanimated 4's worklets runtime ships this resolver for Jest: it skips its
  // `.native` entry points (which need the real native module) and only
  // affects requests involving `react-native-worklets`.
  resolver: 'react-native-worklets/jest/resolver.js',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|react-native-qrcode-svg)',
  ],
  // `qa/` holds the separate QA suite (Playwright + its own Jest config, `npm run qa:db`).
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/qa/'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}'],
};

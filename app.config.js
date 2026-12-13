// Extends app.json. Expo only exposes `EXPO_PUBLIC_*` variables to app code,
// so `METRIQO_SUPPORT_EMAIL` is passed through `extra` and read with expo-constants.
//
// Google Sign-In (`@react-native-google-signin/google-signin`): Android needs no
// config plugin — the native module autolinks and is configured at runtime with
// `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. iOS needs its URL scheme registered, so the
// plugin is added only when `GOOGLE_IOS_URL_SCHEME` (the reversed iOS client ID,
// `com.googleusercontent.apps.…`) is set. Without options the plugin would switch
// to Firebase mode and require a google-services.json, which Metriqo doesn't use.
// Placeholder values (e.g. "-") on an EAS environment are ignored rather than
// failing the plugin's validation.
const rawIosUrlScheme = process.env.GOOGLE_IOS_URL_SCHEME?.trim();
const iosUrlScheme = rawIosUrlScheme?.startsWith('com.googleusercontent.apps')
  ? rawIosUrlScheme
  : undefined;

module.exports = ({ config }) => ({
  ...config,
  plugins: [
    ...(config.plugins ?? []),
    ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }]] : []),
  ],
  extra: {
    ...config.extra,
    supportEmail: process.env.METRIQO_SUPPORT_EMAIL ?? '',
  },
});

// Extends app.json. Expo only exposes `EXPO_PUBLIC_*` variables to app code,
// so `METRIQO_SUPPORT_EMAIL` is passed through `extra` and read with expo-constants.
module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    supportEmail: process.env.METRIQO_SUPPORT_EMAIL ?? '',
  },
});

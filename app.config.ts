import type { ExpoConfig } from 'expo/config'

// Google iOS OAuth client id (from Firebase's GoogleService-Info.plist, CLIENT_ID). Its reversed form is the
// URL scheme Google redirects back to after sign-in.
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? ''
const iosUrlScheme = iosClientId
  ? iosClientId.split('.').reverse().join('.')
  : 'com.googleusercontent.apps.PLACEHOLDER'

const config: ExpoConfig = {
  name: 'ZuuPanel',
  slug: 'zuupanel',
  owner: 'zuulab',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  scheme: 'zuupanel',
  ios: {
    bundleIdentifier: 'com.zuulab.panel',
    supportsTablet: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSFaceIDUsageDescription: 'Yönetim paneline hızlı ve güvenli giriş için Face ID kullanılır.',
    },
  },
  plugins: [
    ['@react-native-google-signin/google-signin', { iosUrlScheme }],
    'expo-secure-store',
    'expo-sharing',
    'expo-web-browser',
    'expo-local-authentication',
    // Custom push sounds: the server picks one by file name (order.wav, delivered.wav, return.wav)
    [
      'expo-notifications',
      { sounds: ['./assets/sounds/order.wav', './assets/sounds/delivered.wav', './assets/sounds/return.wav'] },
    ],
  ],
  extra: {
    panelUrl: process.env.EXPO_PUBLIC_PANEL_URL ?? 'https://dashboard.zuulab.com',
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
    googleIosClientId: iosClientId,
    eas: { projectId: 'f4ae98a3-f768-4c73-96c7-29d51235db78' },
  },
}

export default config

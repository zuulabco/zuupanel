import type { ExpoConfig } from 'expo/config'

// Google iOS OAuth client id (from Firebase's GoogleService-Info.plist, CLIENT_ID). Its reversed form is the
// URL scheme Google redirects back to after sign-in.
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? ''
const iosUrlScheme = iosClientId
  ? iosClientId.split('.').reverse().join('.')
  : 'com.googleusercontent.apps.PLACEHOLDER'

// Apple push environment. TestFlight / App Store builds must use "production", or every push is silently
// dropped, so that is the default (the EAS build profile is not always visible while the config is read).
// Only a development build signed for one's own phone needs "development": EAS's development profile,
// or a local `ZUUPANEL_DEV_PUSH=1 npx expo run:ios --device` build.
const isStoreBuild = process.env.EAS_BUILD_PROFILE !== 'development' && process.env.ZUUPANEL_DEV_PUSH !== '1'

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
    // Custom push sounds: the server picks one by file name (order / delivered / return / cancel .wav).
    // mode: see isStoreBuild above.
    [
      'expo-notifications',
      {
        mode: isStoreBuild ? 'production' : 'development',
        sounds: [
          './assets/sounds/order.wav',
          './assets/sounds/delivered.wav',
          './assets/sounds/return.wav',
          './assets/sounds/cancel.wav',
        ],
      },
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

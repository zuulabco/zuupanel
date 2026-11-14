import { initializeApp, getApps } from 'firebase/app'
import { initializeAuth, getAuth } from 'firebase/auth'
// Metro resolves firebase/auth to its React Native build, which has this export; the typings do not.
// @ts-expect-error missing from the default typings
import { getReactNativePersistence } from 'firebase/auth'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { FIREBASE_CONFIG } from './config'

const existing = getApps()[0]
export const app = existing ?? initializeApp(FIREBASE_CONFIG)
// Keeps the Google identity on the device, so the panel opens signed in on the next launch.
export const auth = existing
  ? getAuth(app)
  : initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })

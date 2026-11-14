import Constants from 'expo-constants'

const extra = (Constants.expoConfig?.extra ?? {}) as {
  panelUrl: string
  googleWebClientId: string
  googleIosClientId: string
}

/** The admin panel (same site the browser uses). */
export const PANEL_URL = extra.panelUrl.replace(/\/$/, '')
export const PANEL_HOST = new URL(PANEL_URL).host
export const GOOGLE_WEB_CLIENT_ID = extra.googleWebClientId
export const GOOGLE_IOS_CLIENT_ID = extra.googleIosClientId

// Public Firebase web config of the shop (not secrets: the same values ship in the site's pages).
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCvrXG38bvihinTTO_zAUc-WNYbSFTuZrE',
  authDomain: 'zuulab-1c82c.firebaseapp.com',
  projectId: 'zuulab-1c82c',
  storageBucket: 'zuulab-1c82c.firebasestorage.app',
  messagingSenderId: '806568704834',
  appId: '1:806568704834:web:21e2f90984eb88b50626db',
}

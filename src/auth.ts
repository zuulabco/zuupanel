import { GoogleSignin, statusCodes, isErrorWithCode } from '@react-native-google-signin/google-signin'
import { GoogleAuthProvider, signInWithCredential, signOut as firebaseSignOut } from 'firebase/auth'
import { auth } from './firebase'
import { GOOGLE_IOS_CLIENT_ID, GOOGLE_WEB_CLIENT_ID, PANEL_URL } from './config'

let configured = false
function configureGoogle() {
  if (configured) return
  GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID })
  configured = true
}

export type PanelUser = { email: string; name: string | null; role: string }

const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN']

/** Asks the shop's server who this Firebase identity is. Only admins may use the app. */
async function verifyAdmin(idToken: string): Promise<PanelUser> {
  const res = await fetch(`${PANEL_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${idToken}` } })
  if (!res.ok) throw new Error('Sunucu oturumu doğrulayamadı. İnternet bağlantınızı kontrol edin.')
  const data = (await res.json()) as { user?: PanelUser }
  const user = data.user
  if (!user || !ADMIN_ROLES.includes(user.role)) {
    throw new Error('Bu Google hesabının yönetim paneline erişim yetkisi yok.')
  }
  return user
}

/** Native Google sign-in -> Firebase -> server check. Returns null if the user cancelled. */
export async function signInWithGoogle(): Promise<PanelUser | null> {
  configureGoogle()
  try {
    const result = await GoogleSignin.signIn()
    if (result.type !== 'success' || !result.data.idToken) return null
    const credential = GoogleAuthProvider.credential(result.data.idToken)
    const cred = await signInWithCredential(auth, credential)
    const user = await verifyAdmin(await cred.user.getIdToken())
    return user
  } catch (err) {
    await signOut()
    if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) return null
    throw err
  }
}

/** Re-checks a Google identity remembered on this device. Null when nobody is signed in or not an admin. */
export async function restoreSession(): Promise<PanelUser | null> {
  await auth.authStateReady()
  const current = auth.currentUser
  if (!current) return null
  try {
    return await verifyAdmin(await current.getIdToken())
  } catch (err) {
    // Offline is not "signed out": keep the identity and let the caller show a retry
    if (err instanceof TypeError) throw err
    await signOut()
    return null
  }
}

export async function getFreshToken(): Promise<string | null> {
  return (await auth.currentUser?.getIdToken()) ?? null
}

export async function signOut(): Promise<void> {
  try {
    configureGoogle()
    await GoogleSignin.signOut()
  } catch {}
  await firebaseSignOut(auth).catch(() => {})
}

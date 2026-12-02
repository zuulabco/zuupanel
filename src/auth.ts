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

/** The server (or Firebase) said this identity is not allowed: the only case that may sign the person out. */
export class AuthRejected extends Error {}

/** Firebase errors that mean the identity itself is gone, as opposed to a network or timing problem. */
const DEAD_IDENTITY_CODES = ['auth/user-token-expired', 'auth/user-disabled', 'auth/user-not-found', 'auth/invalid-user-token']

/** Asks the shop's server who this Firebase identity is. Only admins may use the app. */
async function verifyAdmin(idToken: string): Promise<PanelUser> {
  // The first request after a quiet period can hit a sleeping server or database and fail
  // with a 5xx; it works a moment later. Retry those instead of showing an error.
  let res: Response | null = null
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      res = await fetch(`${PANEL_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${idToken}` } })
      if (res.ok || res.status === 401 || res.status === 403) break
    } catch {
      res = null // no network for a moment
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 1200 * (attempt + 1)))
  }
  if (!res) throw new Error('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.')
  if (res.status === 401 || res.status === 403) throw new AuthRejected('Sunucu bu oturumu kabul etmedi.')
  // 5xx, 429 and the like are temporary: never a reason to sign out
  if (!res.ok) throw new Error('Sunucu şu an yanıt veremiyor. Biraz sonra tekrar deneyin.')
  const data = (await res.json()) as { user?: PanelUser }
  const user = data.user
  if (!user || !ADMIN_ROLES.includes(user.role)) {
    throw new AuthRejected('Bu Google hesabının yönetim paneline erişim yetkisi yok.')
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
    // Only an explicit "no" signs the person out. Offline, server hiccups and token refresh
    // trouble keep the identity so the caller can retry.
    const code = (err as { code?: string } | null)?.code
    if (err instanceof AuthRejected || (code && DEAD_IDENTITY_CODES.includes(code))) {
      await signOut()
      return null
    }
    throw err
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

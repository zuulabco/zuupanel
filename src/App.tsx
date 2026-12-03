import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import * as LocalAuthentication from 'expo-local-authentication'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { restoreSession, signInWithGoogle, signOut, type PanelUser } from './auth'
import PanelWebView, { type PanelHandle } from './PanelWebView'
import { Notifications, hrefOf, registerForPush, unregisterPush } from './push'

type State =
  | { kind: 'loading' }
  | { kind: 'signedOut'; error?: string }
  | { kind: 'locked'; user: PanelUser; attempt: number }
  | { kind: 'ready'; user: PanelUser }

/** Face ID / passcode gate, only when the phone has one set up. */
async function unlock(): Promise<boolean> {
  const enrolled = await LocalAuthentication.isEnrolledAsync().catch(() => false)
  if (!enrolled) return true
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'ZuuPanel', cancelLabel: 'İptal' })
  return r.success
}

/**
 * Face ID is asked only after the app has gone unused this long, also across a full close and reopen,
 * so opening the app (or tapping a notification) within a working session goes straight to the panel.
 */
const LOCK_AFTER_MS = 30 * 60 * 1000
const LAST_ACTIVE_KEY = 'zuupanel.lastActiveAt'

function rememberActive(): void {
  AsyncStorage.setItem(LAST_ACTIVE_KEY, String(Date.now())).catch(() => {})
}

async function wasActiveRecently(): Promise<boolean> {
  const value = Number(await AsyncStorage.getItem(LAST_ACTIVE_KEY).catch(() => null))
  return Number.isFinite(value) && value > 0 && Date.now() - value < LOCK_AFTER_MS
}

/** The push registration is refreshed on return to the app, at most this often (the server keeps one entry per phone). */
const PUSH_REFRESH_MS = 30 * 60 * 1000

export default function App() {
  const dark = useColorScheme() === 'dark'
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [busy, setBusy] = useState(false)
  const panel = useRef<PanelHandle>(null)
  const backgroundedAt = useRef<number | null>(null)
  // Page to open first (the app was started by tapping a notification)
  const [startPath, setStartPath] = useState<string | null>(null)

  // Notification tapped while the app is open or in the background
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const href = hrefOf(r)
      if (href) panel.current?.navigate(href)
    })
    return () => sub.remove()
  }, [])

  // Signed in: register this phone for notifications, and note that the app is in use
  const isReady = state.kind === 'ready'
  const pushRegisteredAt = useRef(0)
  useEffect(() => {
    if (!isReady) return
    rememberActive()
    pushRegisteredAt.current = Date.now()
    void registerForPush()
  }, [isReady])

  const boot = useCallback(async () => {
    setState({ kind: 'loading' })
    try {
      setStartPath(hrefOf(await Notifications.getLastNotificationResponseAsync()))
    } catch {}
    // A slow network or a server hiccup right at launch must not look like "signed out":
    // try a few times before giving up (the Google identity stays on the phone either way).
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const user = await restoreSession()
        if (!user) setState({ kind: 'signedOut' })
        else if (await wasActiveRecently()) setState({ kind: 'ready', user })
        else setState({ kind: 'locked', user, attempt: 0 })
        return
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)))
      }
    }
    setState({ kind: 'signedOut', error: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edin.' })
  }, [])

  useEffect(() => {
    void boot()
  }, [boot])

  // locked -> Face ID prompt (again on every "Kilidi aç" tap)
  const lockedUser = state.kind === 'locked' ? state.user : null
  const lockedAttempt = state.kind === 'locked' ? state.attempt : 0
  useEffect(() => {
    if (!lockedUser) return
    let cancelled = false
    void unlock().then((ok) => {
      if (!cancelled && ok) setState({ kind: 'ready', user: lockedUser })
    })
    return () => {
      cancelled = true
    }
  }, [lockedUser, lockedAttempt])

  // Leaving the app: remember when. Coming back after a long time: Face ID again.
  // Coming back signed in: refresh the push registration now and then, so one failed attempt heals itself.
  const stateRef = useRef(state)
  stateRef.current = state
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      const cur = stateRef.current
      if (s === 'background') {
        backgroundedAt.current = Date.now()
        if (cur.kind === 'ready') rememberActive()
        return
      }
      if (s !== 'active') return
      const awayTooLong = backgroundedAt.current !== null && Date.now() - backgroundedAt.current > LOCK_AFTER_MS
      backgroundedAt.current = null
      if (cur.kind !== 'ready') return
      if (awayTooLong) {
        setState({ kind: 'locked', user: cur.user, attempt: 0 })
        return
      }
      rememberActive()
      if (Date.now() - pushRegisteredAt.current > PUSH_REFRESH_MS) {
        pushRegisteredAt.current = Date.now()
        void registerForPush()
      }
    })
    return () => sub.remove()
  }, [])

  const login = async () => {
    setBusy(true)
    try {
      const user = await signInWithGoogle()
      if (user) setState({ kind: 'ready', user })
    } catch (e) {
      setState({ kind: 'signedOut', error: e instanceof Error ? e.message : 'Giriş başarısız oldu.' })
    } finally {
      setBusy(false)
    }
  }

  const sessionLost = useCallback(async (reason?: 'logout') => {
    await unregisterPush()
    await signOut()
    setState(reason === 'logout' ? { kind: 'signedOut' } : { kind: 'signedOut', error: 'Oturum sona erdi, tekrar giriş yapın.' })
  }, [])

  const bg = dark ? '#0b0b0c' : '#ffffff'
  const fg = dark ? '#ffffff' : '#111111'

  return (
    <SafeAreaProvider>
      {/* The panel is light-only and runs edge to edge: dark status bar text whatever the phone's theme */}
      <StatusBar style={isReady || !dark ? 'dark' : 'light'} />
      <SafeAreaView
        style={{ flex: 1, backgroundColor: isReady ? '#f4f7fb' : bg }}
        edges={isReady ? [] : ['top', 'left', 'right', 'bottom']}
      >
        {state.kind === 'ready' ? (
          <PanelWebView ref={panel} onSessionLost={sessionLost} initialPath={startPath} />
        ) : state.kind === 'signedOut' ? (
          <View style={styles.center}>
            <Text style={[styles.brand, { color: fg }]}>ZuuPanel</Text>
            <Text style={styles.sub}>Zuulab yönetim paneli</Text>
            <Pressable style={[styles.btn, { backgroundColor: fg }]} onPress={login} disabled={busy}>
              {busy ? <ActivityIndicator color={bg} /> : <Text style={[styles.btnText, { color: bg }]}>Google ile giriş yap</Text>}
            </Pressable>
            {state.error ? <Text style={styles.error}>{state.error}</Text> : null}
          </View>
        ) : state.kind === 'locked' ? (
          <View style={styles.center}>
            <Text style={[styles.brand, { color: fg }]}>ZuuPanel</Text>
            <Text style={styles.sub}>{state.user.email}</Text>
            <Pressable
              style={[styles.btn, { backgroundColor: fg }]}
              onPress={() => setState({ ...state, attempt: state.attempt + 1 })}
            >
              <Text style={[styles.btnText, { color: bg }]}>Kilidi aç</Text>
            </Pressable>
            <Pressable onPress={() => void sessionLost('logout')} style={{ marginTop: 22 }}>
              <Text style={styles.link}>Çıkış yap</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.center}>
            <ActivityIndicator size="large" />
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  brand: { fontSize: 34, fontWeight: '800', letterSpacing: -0.5 },
  sub: { fontSize: 15, color: '#888', marginTop: 6, marginBottom: 36 },
  btn: { minWidth: 240, alignItems: 'center', paddingVertical: 15, borderRadius: 14 },
  btnText: { fontSize: 16, fontWeight: '600' },
  link: { color: '#888', fontSize: 14 },
  error: { color: '#d33', marginTop: 20, textAlign: 'center', fontSize: 14, lineHeight: 20 },
})

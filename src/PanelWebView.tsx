import { forwardRef, type ComponentType, type RefAttributes, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { ActivityIndicator, Alert, AppState, Linking, StyleSheet, Text, View, Pressable } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { PANEL_HOST, PANEL_URL } from './config'
import { getFreshToken } from './auth'
import { downloadAndShare, isFileUrl } from './download'

export type PanelHandle = { reload: () => void; navigate: (path: string) => void }

/** Runs inside the page: asks the shop for the session cookie with the Google identity of this device. */
function syncScript(token: string): string {
  return `(function(){
    fetch('/api/auth/sync',{method:'POST',headers:{'Authorization':'Bearer ${token}','Content-Type':'application/json'},body:'{}',credentials:'include'})
      .then(function(r){window.ReactNativeWebView.postMessage(JSON.stringify({type:'sync',ok:r.ok,status:r.status}))})
      .catch(function(){window.ReactNativeWebView.postMessage(JSON.stringify({type:'sync',ok:false,status:0}))});
  })();true;`
}

type Insets = { top: number; bottom: number; left: number; right: number }

/**
 * App-only page setup, injected by the app into the panel page (the public website and browsers never get it).
 * The panel runs edge to edge, so its floating top bar, bottom bar and page edges are moved clear of the status bar,
 * the home indicator and the side notch. The phone's own measurements are written in as plain pixels: the page's
 * env(safe-area-inset-*) values read 0 inside this web view. The panel's CSS-module class names carry a build hash
 * in front ("_4WpgRW_topbar"), so the bars are matched by the ending of their class name.
 */
function appChrome(i: Insets): string {
  const css =
    `html{padding-left:${i.left}px;padding-right:${i.right}px}` +
    `@media (max-width:1024px){` +
    `[class$="_topbar"],[class*="_topbar "]{margin-top:${10 + i.top}px!important;top:${10 + i.top}px!important}` +
    `[class$="_bottomNav"],[class*="_bottomNav "]{bottom:${10 + i.bottom}px!important}` +
    `[class$="_contentArea"],[class*="_contentArea "]{padding-bottom:${104 + i.bottom}px!important}` +
    `}`
  return `(function(){function go(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};document.head.appendChild(s)}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go);else go()})();`
}

/** Tells the app when the panel's own "Çıkış" button signs out, so the app signs out too instead of logging straight back in. */
const LOGOUT_HOOK = `(function(){var f=window.fetch;window.fetch=function(u){try{var s=typeof u==='string'?u:(u&&u.url)||'';if(s.indexOf('/api/auth/logout')>-1)window.ReactNativeWebView.postMessage(JSON.stringify({type:'logout'}))}catch(e){}return f.apply(this,arguments)}})();true;`

const PANEL_ORIGIN_RE = new RegExp(`^https?://${PANEL_HOST.replace(/\./g, '\\.')}(/|$)`)

// The package's typings intersect the iOS, Android and Windows props, which turns some of them into `never`.
const Web = WebView as unknown as ComponentType<Record<string, any> & RefAttributes<WebView>>

type Props = { onSessionLost: (reason?: 'logout') => void; initialPath?: string | null }

const PanelWebView = forwardRef<PanelHandle, Props>(function PanelWebView({ onSessionLost, initialPath }, ref) {
  const web = useRef<WebView>(null)
  const insets = useSafeAreaInsets()
  const [synced, setSynced] = useState(false)
  const [failed, setFailed] = useState(false)
  // The panel has one (light) look, so the area behind it is always its own page colour
  const bg = '#f4f7fb'

  const syncRetries = useRef(0)

  const sync = useCallback(async () => {
    let token: string | null
    try {
      token = await getFreshToken()
    } catch {
      return // token refresh needs the network: try again on the next sync, stay signed in
    }
    if (!token) return onSessionLost()
    web.current?.injectJavaScript(syncScript(token))
  }, [onSessionLost])

  useImperativeHandle(
    ref,
    () => ({
      reload: () => web.current?.reload(),
      navigate: (path: string) => web.current?.injectJavaScript(`location.href=${JSON.stringify(path)};true;`),
    }),
    [],
  )

  // Coming back to the app: the 7-day cookie is renewed, so the panel never logs out while the app is in use
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void sync()
    })
    return () => sub.remove()
  }, [sync])

  const share = useCallback(async (url: string) => {
    try {
      await downloadAndShare(url)
    } catch {
      Alert.alert('Dosya alınamadı', 'Dosya indirilemedi. Bağlantınızı kontrol edip tekrar deneyin.')
    }
  }, [])

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(e.nativeEvent.data) as { type: string; ok?: boolean; status?: number }
        if (msg.type === 'logout') return onSessionLost('logout')
        if (msg.type === 'sync') {
          if (msg.ok) {
            syncRetries.current = 0
            setSynced(true)
            // first sync: reload so the panel starts with the cookie in place
            if (!synced) web.current?.reload()
          } else if (msg.status === 401 || msg.status === 403) {
            // the server explicitly refused this identity: the only reason to sign out
            onSessionLost()
          } else if (syncRetries.current < 4) {
            // no network yet after coming back, a 429 or a 5xx: stay signed in and try again shortly
            syncRetries.current += 1
            setTimeout(() => void sync(), 2500 * syncRetries.current)
          }
        }
      } catch {}
    },
    [onSessionLost, synced, sync],
  )

  const handleRequest = useCallback(
    (req: { url: string; isTopFrame?: boolean }) => {
      const { url } = req
      if (url.startsWith('about:') || url.startsWith('blob:') || url.startsWith('data:')) return true
      if (PANEL_ORIGIN_RE.test(url)) {
        if (isFileUrl(url, PANEL_HOST) && req.isTopFrame !== false) {
          void share(url)
          return false
        }
        return true
      }
      // Google / Firebase sign-in frames inside the panel's own login window
      if (/^https:\/\/([a-z0-9-]+\.)*(google|gstatic|firebaseapp|googleapis)\.com\//.test(url)) return true
      // everything else (carrier tracking pages, mailto:, tel:, other sites) opens outside the app
      void Linking.openURL(url).catch(() => {})
      return false
    },
    [share],
  )

  if (failed) {
    return (
      <View style={[styles.center, { backgroundColor: bg }]}>
        <Text style={[styles.title, { color: '#111' }]}>Bağlanılamadı</Text>
        <Text style={styles.sub}>İnternet bağlantınızı kontrol edin.</Text>
        <Pressable
          style={styles.btn}
          onPress={() => {
            setFailed(false)
            web.current?.reload()
          }}
        >
          <Text style={styles.btnText}>Tekrar dene</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <Web
      ref={web}
      injectedJavaScriptBeforeContentLoaded={LOGOUT_HOOK + appChrome(insets) + 'true;'}
      source={{ uri: PANEL_URL + (initialPath ?? '') }}
      style={{ flex: 1, backgroundColor: bg }}
      containerStyle={{ backgroundColor: bg }}
      originWhitelist={['*']}
      sharedCookiesEnabled
      thirdPartyCookiesEnabled
      pullToRefreshEnabled
      allowsBackForwardNavigationGestures
      allowsInlineMediaPlayback
      applicationNameForUserAgent="ZuuPanelApp/1.0"
      // the panel draws edge to edge; the app keeps the status bar / home indicator areas clear itself
      contentInsetAdjustmentBehavior="never"
      onLoadEnd={() => {
        if (!synced) void sync()
      }}
      onError={() => setFailed(true)}
      onHttpError={(e: { nativeEvent: { statusCode: number; url: string } }) => {
        if (e.nativeEvent.statusCode >= 500 && e.nativeEvent.url === `${PANEL_URL}/`) setFailed(true)
      }}
      onContentProcessDidTerminate={() => web.current?.reload()}
      onMessage={onMessage}
      onShouldStartLoadWithRequest={handleRequest}
      onOpenWindow={(e: { nativeEvent: { targetUrl: string } }) => {
        const url = e.nativeEvent.targetUrl
        if (isFileUrl(url, PANEL_HOST)) void share(url)
        else if (PANEL_ORIGIN_RE.test(url)) web.current?.injectJavaScript(`location.href=${JSON.stringify(url)};true;`)
        else void Linking.openURL(url).catch(() => {})
      }}
      onFileDownload={(e: { nativeEvent: { downloadUrl: string } }) => void share(e.nativeEvent.downloadUrl)}
      startInLoadingState
      renderLoading={() => (
        <View style={[styles.center, StyleSheet.absoluteFill, { backgroundColor: bg }]}>
          <ActivityIndicator size="large" />
        </View>
      )}
    />
  )
})

export default PanelWebView

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 8 },
  sub: { fontSize: 15, color: '#888', marginBottom: 20, textAlign: 'center' },
  btn: { backgroundColor: '#111', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 },
  btnText: { color: '#fff', fontWeight: '600', fontSize: 15 },
})

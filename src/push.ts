import * as Notifications from 'expo-notifications'
import Constants from 'expo-constants'
import { PANEL_URL } from './config'
import { getFreshToken } from './auth'

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

let currentToken: string | null = null

async function call(method: 'POST' | 'DELETE', token: string): Promise<void> {
  const idToken = await getFreshToken()
  if (!idToken) return
  await fetch(`${PANEL_URL}/api/admin/devices`, {
    method,
    headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
}

/** Asks for permission and registers this phone for new-order notifications. Quietly does nothing if refused. */
export async function registerForPush(): Promise<void> {
  try {
    const projectId = (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)?.projectId
    if (!projectId) return
    let { status } = await Notifications.getPermissionsAsync()
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status
    if (status !== 'granted') return
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId })
    currentToken = data
    await call('POST', data)
  } catch {
    // notifications are a bonus; the panel works without them
  }
}

export async function unregisterPush(): Promise<void> {
  try {
    if (currentToken) await call('DELETE', currentToken)
  } catch {}
  currentToken = null
  await Notifications.setBadgeCountAsync(0).catch(() => {})
}

/** The admin path inside a tapped notification, or null. Only same-site paths are accepted. */
export function hrefOf(response: Notifications.NotificationResponse | null): string | null {
  const href = response?.notification.request.content.data?.href
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//') ? href : null
}

export { Notifications }

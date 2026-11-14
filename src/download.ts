import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { getFreshToken } from './auth'

/**
 * Files the panel produces (shipping labels, invoices, exports) come from /api/... addresses. A web view would
 * just show them with no way back, so they are fetched here and handed to the iOS share sheet instead
 * (save to Files, print, AirDrop, send).
 */
export function isFileUrl(url: string, panelHost: string): boolean {
  try {
    const u = new URL(url)
    return u.host === panelHost && u.pathname.startsWith('/api/')
  } catch {
    return false
  }
}

export async function downloadAndShare(url: string): Promise<void> {
  const token = await getFreshToken()
  const dir = new Directory(Paths.cache, 'downloads')
  if (!dir.exists) dir.create()
  const file = await File.downloadFileAsync(url, dir, {
    idempotent: true,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  await Sharing.shareAsync(file.uri)
}

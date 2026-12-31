import { cleanText, photoId, randomId } from './gallery.js'

const key = 'nas_gallery_config'
const range = (value, min, max, fallback) => (
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback
)
const wall = { id: '3d-wall-default', name: '探索 3D 墙', viewType: '3d' }

export function settings(raw = {}) {
  const albums = new Map()
  for (const item of Array.isArray(raw.albums) ? raw.albums : []) {
    if (!item || !/^(album_|3d-wall-)[\w-]+$/.test(item.id)) continue
    const name = cleanText(item.name).trim()
    if (name) albums.set(item.id, { id: item.id, name, viewType: item.viewType === '3d' ? '3d' : 'grid' })
  }
  if (!albums.has(wall.id)) albums.set(wall.id, wall)
  return {
    albums: [...albums.values()],
    theme: raw.theme === 'light' ? 'light' : 'dark',
    gridSize: ['small', 'medium', 'large'].includes(raw.gridSize) ? raw.gridSize : 'medium',
    showHighlights: raw.showHighlights !== false,
    bgPhoto: typeof raw.bgPhoto === 'string' && photoId.test(raw.bgPhoto) ? raw.bgPhoto : '',
    bgOpacity: range(raw.bgOpacity, 0, 1, 0.85),
    blurLevel: range(raw.blurLevel, 0, 60, 25),
    vaultName: cleanText(raw.vaultName).slice(0, 40) || '至尊收藏室',
    vaultColor: /^#[\da-f]{6}$/i.test(raw.vaultColor) ? raw.vaultColor : '#f46182',
    appIconText: [...cleanText(raw.appIconText)].slice(0, 2).join(''),
    appIconShape: raw.appIconShape === 'rounded-full' ? 'rounded-full' : 'rounded-lg',
    enableSakura: raw.enableSakura === true,
    sakuraType: ['realistic', 'simple', 'snow'].includes(raw.sakuraType) ? raw.sakuraType : 'realistic',
    sakuraSpeed: range(raw.sakuraSpeed, 0.1, 3, 1),
    visualLock: typeof raw.visualLock === 'string' && /^[\da-f]{32}:[\da-f]{64}$/.test(raw.visualLock)
      ? raw.visualLock : ''
  }
}

// A local screen curtain only. The server session is the access boundary.
// Never persist the entered PIN or send it to the server.
export async function lockDigest(pin, salt = randomId()) {
  if (!crypto.subtle) throw Error('此浏览器需通过 HTTPS 或 localhost 才能使用视觉锁')
  const encoder = new TextEncoder()
  const material = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: encoder.encode(salt), iterations: 600000, hash: 'SHA-256'
  }, material, 256)
  return salt + ':' + Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('')
}

export async function checkPin(pin, verifier) {
  if (!verifier) return
  const result = await lockDigest(pin, verifier.split(':')[0])
  if (result !== verifier) throw Error('视觉锁 PIN 不正确')
}

export function saveSettings(data) {
  try {
    localStorage.setItem(key, JSON.stringify(settings(data)))
  } catch {
    throw Error('浏览器不允许保存设置，或本地存储空间不足')
  }
}

export async function loadSettings() {
  let raw
  try { raw = JSON.parse(localStorage.getItem(key) || '{}') }
  catch { throw Error('无法读取本地相册设置，已保留原数据。请检查站点存储权限和旧版配置。') }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('本地配置格式异常，未覆盖原数据')
  const result = settings(raw)
  if (raw.visualLock && !result.visualLock) throw Error('视觉锁记录损坏，未覆盖原数据')
  if (raw.privacyPin && !result.visualLock) result.visualLock = await lockDigest(String(raw.privacyPin))
  // Replace the legacy object as a unit. Drop old remote URLs, access tokens,
  // plaintext PINs and automatic AI choices. Album names and IDs stay intact.
  if (Object.keys(raw).length && JSON.stringify(raw) !== JSON.stringify(result)) saveSettings(result)
  return result
}

export const smartAlbums = {
  smart_people: { name: '人物与合影', words: ['人', '脸', '男', '女', 'portrait', 'people', 'person', '孩', '合影', '微笑'] },
  smart_pets: { name: '宠物乐园', words: ['猫', '狗', 'cat', 'dog', '宠物', 'pet', '喵', '汪'] },
  smart_documents: { name: '证件与卡片', words: ['身份证', '证件', '卡片', 'id card', 'document', '护照', '名片', '文件', '文字', '发票', '收据'] }
}

export const photoId = /^[a-zA-Z0-9_-]{1,50}$/
export const mediaURL = id => {
  if (!photoId.test(String(id))) throw Error('文件标识异常，请检查服务端数据')
  return '/api/photos/' + id + '/media'
}

export const cleanText = value => typeof value === 'string' || typeof value === 'number' ? String(value) : ''
export const isVideo = p => p.meta.mimeType.startsWith('video/')
export const captured = p => Number(p.meta.exif?.dateTimeOriginal) || Number(p.timestamp)

// Only photos explicitly marked as favorites are eligible for a cover.
export function highlights(photos) {
  return photos.filter(p => p.meta.isFavorite && !p.meta.isPrivate && !p.meta.deletedAt && !isVideo(p))
}

// Build ranges from the visible order. An anchor from an older search or
// a different collection can never select something outside this list.
export function pickRange(list, selection, anchor, id) {
  const next = new Set(selection)
  const to = list.findIndex(p => p.id === id)
  if (to < 0) return next
  const from = anchor ? list.findIndex(p => p.id === anchor) : -1
  if (from < 0 || from === to) {
    if (next.has(id)) next.delete(id)
    else next.add(id)
  } else {
    for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(list[i].id)
  }
  return next
}
const day = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long' })
const minute = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'long', timeStyle: 'short' })
export function dateLabel(t, full = false) {
  if (!t || !Number.isFinite(new Date(Number(t)).valueOf())) return '未知时间'
  return (full ? minute : day).format(Number(t))
}

// Metadata edits replace the photo object. Never retain an old record or a
// user's search terms. Album labels stay live across a rename.
const searchIndex = new WeakMap()
function searchableText(p, names) {
  let text = searchIndex.get(p)
  const m = p.meta
  if (text === undefined) {
    const values = [m.text, m.exif?.make, m.exif?.model, m.exif?.lens]
    for (const stamp of new Set([+p.timestamp, captured(p)])) {
      const date = new Date(stamp)
      if (!Number.isFinite(date.valueOf())) continue
      const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate()
      values.push(y + '年' + m + '月' + d + '日', y + '/' + m + '/' + d,
        y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'))
    }
    text = values.map(cleanText).join(' ').toLowerCase()
    searchIndex.set(p, text)
  }
  for (const id of m.albums) text += ' ' + (names.get(id) || '')
  return text
}

// Old installations use both plain descriptions and JSON. Preserve extra
// metadata keys when writing an edit back to a legacy record.
export function metadata(input) {
  let raw = input
  if (typeof input === 'string') {
    try { raw = JSON.parse(input) } catch { raw = null }
  }
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : { text: cleanText(input) }
  return {
    ...obj,
    text: cleanText(obj.text),
    mimeType: cleanText(obj.mimeType).toLowerCase() || 'image/jpeg',
    albums: Array.isArray(obj.albums) ? [...new Set(obj.albums.map(cleanText).filter(Boolean))] : [],
  }
}

export function normalizePhoto(raw) {
  const id = cleanText(raw.id)
  const photo = { id, url: mediaURL(id), timestamp: raw.timestamp, meta: metadata(raw.analysis) }
  if (typeof raw.revision === 'string' && /^[\w-]{43}$/.test(raw.revision)) photo.revision = raw.revision
  if (raw.previews === true && !isVideo(photo)) {
    photo.thumbnail = '/api/photos/' + id + '/preview'
    photo.cover = photo.thumbnail + '?size=1280'
  }
  return photo
}

export function point(lat, lng) {
  if (!cleanText(lat).trim() || !cleanText(lng).trim()) return null
  const y = Number(lat), x = Number(lng)
  return Math.abs(y) <= 90 && Math.abs(x) <= 180 ? [y, x] : null
}

export const locationOf = m => point(m.manualLat, m.manualLng) ?? point(m.exif?.latitude, m.exif?.longitude)
export const formatPoint = pair => pair?.map(c => c.toFixed(5)).join(', ') || '暂无坐标'

export function filterPhotos(photos, route, query, order, albums, unlocked = false) {
  const privateView = route === 'private' || route === 'privateTrash'
  const trash = route === 'trash' || route === 'privateTrash'
  if (privateView && !unlocked) return []
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const names = new Map(albums.map(a => [a.id, a.name.toLowerCase()]))

  const list = photos.filter(p => {
    const m = p.meta
    if (Boolean(m.isPrivate) !== privateView || Boolean(m.deletedAt) !== trash) return false
    if (terms.length) {
      const text = searchableText(p, names)
      if (!terms.every(term => text.includes(term))) return false
    }
    if (privateView || trash || route === 'all') return true
    if (route === 'vault') return m.inVault
    if (route === 'favorites') return m.isFavorite
    if (route === 'videos') return isVideo(p)
    if (route === 'images') return !isVideo(p)
    if (route === 'map') return locationOf(m) !== null
    if (Object.hasOwn(smartAlbums, route)) return smartAlbums[route].words.some(k => m.text.toLowerCase().includes(k))
    return m.albums.includes(route)
  })
  return list.sort((a, b) => {
    if (order === 'capture_desc') return captured(b) - captured(a)
    return order === 'upload_asc' ? a.timestamp - b.timestamp : b.timestamp - a.timestamp
  })
}

export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('')
}

export const newAlbum = name => ({ id: 'album_' + randomId(), name: name.trim(), viewType: 'grid' })

// Album names are per-browser, memberships live in photo metadata. On another
// device, keep orphan memberships accessible without exposing private albums.
export function availableAlbums(albums, photos) {
  const byId = new Map(albums.map(a => [a.id, a]))
  let i = 0
  for (const { meta } of photos) {
    if (meta.isPrivate || meta.deletedAt) continue
    for (const id of meta.albums) {
      if (!byId.has(id) && /^(album_|3d-wall-)/.test(id)) {
        byId.set(id, { id, name: '已恢复的相册 ' + ++i, viewType: 'grid' })
      }
    }
  }
  return [...byId.values()]
}

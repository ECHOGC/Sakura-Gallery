import { metadata, randomId } from './gallery.js'

export const mediaTypes = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif',
  'video/mp4', 'video/webm', 'video/quicktime'
]

export function asDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('读取文件失败'))
    reader.onabort = () => reject(Error('已取消读取'))
    reader.readAsDataURL(file)
  })
}

async function readExif(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return null
  try {
    const { default: exifr } = await import('exifr')
    const e = await exifr.parse(file, { tiff: true, exif: true, gps: true, xmp: false, iptc: false })
    if (!e) return null
    return {
      make: e.Make, model: e.Model, lens: e.LensModel, fNumber: e.FNumber,
      exposureTime: e.ExposureTime, iso: e.ISO,
      dateTimeOriginal: e.DateTimeOriginal ? new Date(e.DateTimeOriginal).getTime() : null,
      latitude: e.latitude, longitude: e.longitude
    }
  } catch { return null }
}

export async function uploadRecord(file, maxBytes, route, album) {
  if (!mediaTypes.includes(file.type)) throw Error('只支持 JPG、PNG、GIF、WebP、AVIF、MP4、WebM 或 MOV')
  if (file.size > maxBytes || file.size === 0) throw Error('文件为空或超过 ' + (maxBytes / 1048576).toFixed(1) + ' MiB')
  const meta = metadata({
    text: '', mimeType: file.type, exif: await readExif(file),
    isFavorite: route === 'favorites', inVault: route === 'vault',
    albums: album ? [album.id] : [], deletedAt: null, isPrivate: route === 'private',
    manualLat: null, manualLng: null
  })
  return {
    id: randomId(), url: await asDataURL(file), timestamp: Date.now(), analysis: JSON.stringify(meta),
    analyzing: false, x: 0, y: 0, width: 0, height: 0, z: 0, rotZ: 0
  }
}

// Read only rendered pixels. Never send the source file or a fallback URL.
export async function previewJPEG(img) {
  if (!img?.complete || !img.naturalWidth || !img.naturalHeight) throw Error('请等图片加载完成后再试')
  const ratio = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio))
  canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('无法创建缩略图')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82))
  if (blob?.type !== 'image/jpeg' || !blob.size || blob.size > 2097152) throw Error('缩略图生成失败，未发送图片')
  return asDataURL(blob)
}

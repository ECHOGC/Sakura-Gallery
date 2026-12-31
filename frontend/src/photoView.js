import { isVideo } from './gallery.js'

export function railWindow(length, index, count) {
  const start = Math.max(0, Math.min(length - count, index - Math.floor(count / 2)))
  return Array.from({ length: Math.min(count, length) }, (_, i) => start + i)
}

export function nextSlide(photos, index) {
  for (let delta = 1; delta < photos.length; delta++) {
    const p = photos[(index + delta) % photos.length]
    if (!isVideo(p) && !p.meta.isPrivate && !p.meta.deletedAt) return delta
  }
  return 0
}

export const fit = { scale: 1, x: 0, y: 0 }
export const maxScale = 5
const clamp = (n, limit) => limit ? Math.max(-limit, Math.min(limit, n)) : 0

// The object-fit box includes letterboxing. Clamp to the actual photograph,
// so a portrait cannot be dragged out of a landscape frame (or vice versa).
export function constrain({ scale, x, y }, { width, height, naturalWidth, naturalHeight }) {
  if (scale <= 1 || !naturalWidth || !naturalHeight || !width || !height) return fit
  const factor = Math.min(width / naturalWidth, height / naturalHeight) * scale
  return {
    scale,
    x: clamp(x, Math.max(0, (naturalWidth * factor - width) / 2)),
    y: clamp(y, Math.max(0, (naturalHeight * factor - height) / 2))
  }
}

// Anchor and destination are relative to the center of the viewport.
export function refocus(view, target, frame, anchor = fit, destination = anchor) {
  const scale = Math.min(maxScale, Math.max(1, target))
  return constrain({
    scale,
    x: destination.x + (view.x - anchor.x) * scale / view.scale,
    y: destination.y + (view.y - anchor.y) * scale / view.scale
  }, frame)
}

export function swipeDirection(dx, dy) {
  return Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.75 ? -Math.sign(dx) : 0
}

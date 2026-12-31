import { captured, dateLabel } from './gallery.js'

// Build only numeric ranges, once per sort or filter. Keep an entire day's
// photos in source order, including days with thousands of burst shots.
export function groupDates(photos, order, vault) {
  if (vault) return photos.length ? [{ start: 0, count: photos.length, title: '' }] : []
  const days = []
  for (let i = 0; i < photos.length; i++) {
    const p = photos[i]
    const stamp = order === 'capture_desc' ? captured(p) : +p.timestamp
    const date = new Date(stamp)
    const key = stamp && Number.isFinite(date.valueOf()) ? date.setHours(0, 0, 0, 0) : null
    const previous = days.at(-1)
    if (previous && key === previous.key) previous.count++
    else days.push({ key, start: i, count: 1, title: dateLabel(stamp),
      month: key == null ? '未知时间' : date.getFullYear() + '年' + (date.getMonth() + 1) + '月' })
  }
  return days
}

export function measureRows(days, available, size, narrow, vault) {
  const width = Math.max(1, available)
  const [minimum, gap, mobileColumns, aspect] = vault
    ? [190, narrow ? 14 : 32, 2, 4 / 3]
    : size === 'small' ? [112, narrow ? 3 : 5, 4, 1]
    : size === 'large' ? [245, narrow ? 7 : 13, 2, .75]
    : [155, narrow ? 5 : 9, 3, 1]
  const columns = narrow ? mobileColumns : Math.max(1, Math.floor((width + gap) / (minimum + gap)))
  const height = Math.max(1, Math.round((width - (columns - 1) * gap) / columns * aspect))
  const rows = [], months = []
  let y = vault ? 24 : 0
  for (const day of days) {
    if (day.month && months.at(-1)?.name !== day.month) months.push({ name: day.month, top: y })
    for (let i = 0; i < day.count; i += columns) {
      const heading = i === 0 && day.title ? day : null
      const start = day.start + i
      const imageTop = y + (heading ? 54 : 0)
      rows.push({ start, end: start + Math.min(columns, day.count - i),
        top: y, imageTop, bottom: imageTop + height, heading, monthIndex: months.length - 1 })
      y = imageTop + height + gap
    }
  }
  return { rows, months, columns, height, gap, total: y }
}

// Locate by scroll offset or by photo index without traversing the full list.
export function rowAt(rows, value, key = 'top') {
  let lo = 0, hi = rows.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (rows[mid][key] <= value) lo = mid + 1
    else hi = mid
  }
  return Math.max(0, lo - 1)
}

export function visibleRows(rows, top, height) {
  const margin = Math.max(300, height * .65)
  return rows.slice(rowAt(rows, top - margin), rowAt(rows, top + height + margin) + 1)
}

export function moveIndex(key, index, rows) {
  const row = rowAt(rows, index, 'start')
  const last = rows.at(-1).end - 1
  if (key === 'Home') return 0
  if (key === 'End') return last
  if (key === 'ArrowLeft') return Math.max(0, index - 1)
  if (key === 'ArrowRight') return Math.min(last, index + 1)
  if (key !== 'ArrowUp' && key !== 'ArrowDown') return null
  const next = rows[row + (key === 'ArrowUp' ? -1 : 1)]
  return next ? Math.min(next.end - 1, next.start + index - rows[row].start) : index
}

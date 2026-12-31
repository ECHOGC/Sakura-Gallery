import { clusterPoints } from '../src/clusters.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterPhotos, highlights, pickRange } from '../src/gallery.js'
import { groupDates, measureRows, moveIndex, rowAt, visibleRows } from '../src/timeline.js'
import { settings } from '../src/preferences.js'

test('many identical places become one marker and offscreen photos stay out of the map', () => {
  const points = Array.from({ length: 10000 }, (_, i) => ({ id: i, pos: { x: 200, y: 240 } }))
  points.push({ pos: { x: 400, y: 240 } }, { pos: { x: -300, y: 50 } })
  const groups = clusterPoints(points, p => p, 700, 500)
  assert.deepEqual(groups.map(g => g.length), [10000, 1])
  assert.equal(groups[0].at(-1).id, 9999)
})

test('cover eligibility excludes hidden, deleted, video and non-favorite media', () => {
  const photos = [{}, { isPrivate: true }, { deletedAt: 1234 }, { mimeType: 'video/mp4' }, { isFavorite: false }]
    .map((data, i) => ({ id: String(i), meta: { isFavorite: true, mimeType: 'image/jpeg', ...data } }))
  assert.deepEqual(highlights(photos), [photos[0]])
})

test('range selection uses displayed order and ignores missing anchors', () => {
  const photos = ['d', 'b', 'c', 'a'].map(id => ({ id }))
  const start = new Set(['a'])
  assert.deepEqual([...pickRange(photos, start, 'c', 'd')], ['a', 'd', 'b', 'c'])
  assert.deepEqual([...pickRange(photos, start, 'absent', 'b')], ['a', 'b'])
  assert.deepEqual([...pickRange(photos, start, null, 'a')], [])
  assert.deepEqual([...start], ['a'])
})

test('grid and cover preferences survive normalization without touching the visual lock', () => {
  const visualLock = 'f'.repeat(32) + ':' + 'e'.repeat(64)
  const cfg = settings(settings({ showHighlights: false, gridSize: 'small', visualLock }))
  assert.equal(cfg.showHighlights, false)
  assert.equal(cfg.gridSize, 'small')
  assert.equal(cfg.visualLock, visualLock)
  assert.equal(settings({ gridSize: 'unexpected' }).gridSize, 'medium')
})

test('a burst with 10,000 photos only creates rows around the viewport', () => {
  const photos = Array.from({ length: 10000 }, (_, i) => ({ timestamp: Date.UTC(2026, 0, 1) + i }))
  const groups = groupDates(photos, 'upload_asc', false)
  assert.equal(groups.length, 1)
  for (const width of [318, 1024, 1530]) {
    for (const size of ['small', 'medium', 'large']) {
      const { rows, total } = measureRows(groups, width, size, width < 768, false)
      assert.equal(rows[0].start, 0)
      assert.equal(rows.at(-1).end, photos.length)
      for (const start of [0, Math.floor(total / 2), total - 720]) {
        const visible = visibleRows(rows, start, 720)
        assert.ok(visible[0].top <= start && visible.at(-1).bottom >= start + 720 - 16)
        assert.ok(visible.at(-1).end - visible[0].start < 280)
        assert.equal(rows[rowAt(rows, visible.at(-1).start, 'start')], visible.at(-1))
      }
    }
  }
})

test('month navigation and keyboard movement cross ragged rows without losing photos', () => {
  const days = [0, 0, 0, 0, 2, 3, 3].map(month => ({ timestamp: new Date(2026, month, 3).getTime() }))
  const groups = groupDates(days, 'upload_asc', false)
  const { months, rows } = measureRows(groups, 360, 'medium', true, false)
  assert.equal(months.length, 3)
  assert.equal(rows[rowAt(rows, months[1].top)].start, 4)
  assert.equal(moveIndex('ArrowDown', 2, rows), 3)
  assert.equal(moveIndex('ArrowUp', 4, rows), 3)
  assert.equal(moveIndex('ArrowRight', 3, rows), 4)
  assert.equal(moveIndex('Home', 5, rows), 0)
  assert.equal(moveIndex('End', 0, rows), 6)
  assert.equal(moveIndex('ArrowDown', 6, rows), 6)
  assert.equal(moveIndex('Tab', 5, rows), null)
  assert.equal(groupDates(days, 'upload_asc', true).length, 1)
})

test('search reflects new album labels and edited text and matches both local dates', () => {
  const p = { timestamp: new Date(2025, 1, 1).getTime(), meta: {
    text: 'Beach', exif: { dateTimeOriginal: new Date(2024, 9, 31).getTime() }, albums: ['album_1']
  } }
  const matches = (q, name = '海边', photo = p) =>
    filterPhotos([photo], 'all', q, 'upload_desc', [{ name, id: 'album_1' }]).length
  assert.equal(matches('2024-10-31 Beach 2025/2/1 海边'), 1)
  assert.equal(matches('2024年10月31日 海边', '新相册'), 0)
  assert.equal(matches('2024年10月31日 新相册', '新相册'), 1)
  assert.equal(matches('Beach', '新相册', { ...p, meta: { ...p.meta, text: '已改' } }), 0)
})

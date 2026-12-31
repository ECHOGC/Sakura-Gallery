import { test } from 'node:test'
import assert from 'node:assert/strict'
import { highlights, pickRange } from '../src/gallery.js'
import { settings } from '../src/preferences.js'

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

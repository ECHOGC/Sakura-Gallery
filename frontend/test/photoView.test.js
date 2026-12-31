import { test } from 'node:test'
import assert from 'node:assert/strict'
import { constrain, fit, maxScale, nextSlide, railWindow, refocus, swipeDirection } from '../src/photoView.js'

test('filmstrip stays bounded, automatic playback skips videos, deleted and private photos', () => {
  assert.deepEqual(railWindow(3, 2, 7), [0, 1, 2])
  assert.deepEqual(railWindow(10000, 9999, 3), [9997, 9998, 9999])
  assert.deepEqual(railWindow(10000, 500, 5), [498, 499, 500, 501, 502])
  const photos = [{}, { isPrivate: true }, { deletedAt: 10 }, { mimeType: 'video/mp4' }, {}]
    .map(meta => ({ meta: { mimeType: 'image/jpeg', ...meta } }))
  assert.equal(nextSlide(photos, 0), 4)
  assert.equal(nextSlide(photos, 4), 1)
  assert.equal(nextSlide(photos.slice(0, 4), 0), 0)
})

const wide = { width: 640, height: 320, naturalWidth: 1920, naturalHeight: 960 }

test('zoom anchors the cursor and pinch midpoint, respecting both zoom limits', () => {
  const point = { x: 80, y: 40 }
  const zoomed = refocus(fit, 2, wide, point)
  assert.deepEqual(zoomed, { scale: 2, x: -80, y: -40 })
  assert.deepEqual(refocus(fit, 2, wide, point, { x: 110, y: 30 }), { scale: 2, x: -50, y: -50 })
  assert.equal(refocus(zoomed, 53, wide).scale, maxScale)
  assert.deepEqual(refocus(zoomed, 0.5, wide, point), fit)
  assert.deepEqual(refocus(zoomed, 2, { ...wide, naturalWidth: 0 }), fit)
})

test('pan limits follow the contained image when the viewport changes', () => {
  const pan = { scale: 2, x: -1200, y: 890 }
  assert.deepEqual(constrain(pan, wide), { scale: 2, x: -320, y: 160 })
  assert.deepEqual(constrain(pan, { ...wide, height: 1280 }), { scale: 2, x: -320, y: 0 })
  assert.deepEqual(constrain(pan, { ...wide, naturalWidth: 480 }), { scale: 2, x: 0, y: 160 })
  assert.deepEqual(constrain(pan, { ...wide, height: 0 }), fit)
})

test('only deliberate horizontal gestures change photos', () => {
  assert.equal(swipeDirection(-90, 15), 1)
  assert.equal(swipeDirection(88, -29), -1)
  assert.equal(swipeDirection(47, 0), 0)
  assert.equal(swipeDirection(-90, -92), 0)
})

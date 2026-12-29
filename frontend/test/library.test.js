import { test } from 'node:test'
import assert from 'node:assert/strict'
import { availableAlbums, filterPhotos, locationOf, normalizePhoto, metadata, point, randomId } from '../src/gallery.js'
import { api } from '../src/api.js'
import { checkPin, loadSettings, settings } from '../src/preferences.js'
import { previewJPEG, uploadRecord } from '../src/files.js'

const entry = (id, fields = {}) => normalizePhoto({
  id, timestamp: 1700000000000, analysis: JSON.stringify({ text: '猫咪', ...fields })
})

test('legacy descriptions and unrecognized JSON fields survive an edit', () => {
  assert.equal(metadata('相机直出').text, '相机直出')
  assert.equal(metadata('{legacy').text, '{legacy')
  const meta = metadata(JSON.stringify({ text: '描述', extra: { size: 15 }, albums: ['album_1'] }))
  assert.deepEqual(meta.extra, { size: 15 })
  assert.equal(meta.albums[0], 'album_1')
})

test('only same-origin media can be addressed, regardless of stored URL', () => {
  const photo = normalizePhoto({ id: 'abc_1-Z', url: '//invalid.example/offsite', analysis: null })
  assert.equal(photo.url, '/api/photos/abc_1-Z/media')
  assert.throws(() => normalizePhoto({ id: '../photos' }))
  assert.throws(() => normalizePhoto({ id: 'file?name=hello' }))
  assert.match(randomId(), /^[0-9a-f]{32}$/)
})

test('zero coordinates are valid, incomplete and out-of-range coordinates are not', () => {
  assert.deepEqual(locationOf({ manualLat: 0, manualLng: 0, exif: { latitude: 2, longitude: 2 } }), [0, 0])
  assert.deepEqual(locationOf({ exif: { latitude: 0, longitude: -180 } }), [0, -180])
  assert.equal(point('', 17), null)
  assert.equal(point(12, null), null)
  assert.equal(point('90.1', 0), null)
  assert.equal(point(1, 181), null)
})

test('private content never appears in regular albums, searches, maps or recently deleted', () => {
  const photos = [
    entry('ordinary'), entry('hidden', { isPrivate: true, albums: ['album_1'], inVault: true, manualLat: 0, manualLng: 0 }),
    entry('removed', { deletedAt: 1 }), entry('hiddenRemoved', { isPrivate: true, deletedAt: 1 })
  ]
  const ids = (route, unlocked = false) => filterPhotos(photos, route, '猫', '', [], unlocked).map(p => p.id)
  assert.deepEqual(ids('all'), ['ordinary'])
  assert.deepEqual(ids('private'), [])
  assert.deepEqual(ids('private', true), ['hidden'])
  assert.deepEqual(ids('privateTrash', true), ['hiddenRemoved'])
  assert.deepEqual(ids('trash'), ['removed'])
  assert.deepEqual(ids('smart_pets'), ['ordinary'])
  for (const name of ['album_1', 'map', 'vault', 'privateTrash']) assert.deepEqual(ids(name), [])
  assert.deepEqual(availableAlbums([], photos), [])
})

test('search combines EXIF and album names and restores missing memberships', () => {
  const p = entry('p', { exif: { make: 'Camera', model: 'Model' }, albums: ['album_1'] })
  assert.deepEqual(filterPhotos([p], 'all', 'camera 旅行', '', [{ id: 'album_1', name: '旅行摄影' }]), [p])
  assert.equal(availableAlbums([], [p])[0].id, 'album_1')
})

test('legacy preferences retain local albums and discard remote URLs or credentials', () => {
  const albums = [{ name: '旧相册', id: 'album_1', viewType: '3d' }]
  const data = settings({ albums, bgImage: '//invalid.example', privacyPin: randomId(), apiKey: randomId(), autoGenerateAI: true })
  assert.deepEqual(data.albums[0], albums[0])
  for (const key of ['bgImage', 'apiKey', 'autoGenerateAI', 'privacyPin']) assert.equal(Object.hasOwn(data, key), false)
})

test('legacy PIN migrates to a salted verifier and is not persisted in plaintext', async t => {
  const pin = randomId()
  let record = JSON.stringify({ privacyPin: pin, theme: 'light' })
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: () => record, setItem: (_, v) => { record = v } }
  })
  const migrated = await loadSettings()
  assert.equal(migrated.theme, 'light')
  assert.equal(record.includes(pin), false)
  await checkPin(pin, migrated.visualLock)
  await assert.rejects(() => checkPin(randomId(), migrated.visualLock))
  assert.equal((await loadSettings()).visualLock, migrated.visualLock)
  record = '{broken'
  await assert.rejects(() => loadSettings())
  assert.equal(record, '{broken')
})

test('upload rejects active formats, empty or oversized files before reading pixels', async () => {
  for (const file of [{ type: 'image/svg+xml', size: 10 }, { type: 'image/gif', size: 31 }, { type: 'video/mp4', size: 0 }]) {
    await assert.rejects(() => uploadRecord(file, 30, 'all'))
  }
  await assert.rejects(() => previewJPEG(null))
})

test('all session and upload calls stay on the same origin with no automatic AI request', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, ...options })
    return Response.json(path.endsWith('photos') ? { id: 'abc' } : { authenticated: true })
  })
  await api.session()
  await api.login(randomId())
  await api.upload({ id: 'abc' })
  await api.logout()
  assert.deepEqual(calls.map(c => [c.path, c.method]), [
    ['/api/session', 'GET'], ['/api/session', 'POST'], ['/api/photos', 'POST'], ['/api/session', 'DELETE']
  ])
  assert.ok(calls.every(c => c.mode === 'same-origin' && c.redirect === 'error' && c.cache === 'no-store'))
})

test('one incompatible legacy ID does not block valid photos or create a media request', async t => {
  const list = [{ id: '1730000000000123' }, { id: 'custom/id' }, null, { id: 'abc-123' }]
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(list))
  const { photos, skipped } = await api.photos()
  assert.equal(skipped, 2)
  assert.deepEqual(photos.map(p => p.id), ['1730000000000123', 'abc-123'])
  assert.equal(request.mock.callCount(), 1)
})

test('API errors surface locally without passing on server diagnostics', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'sensitive diagnostics' }, { status: 500 }))
  await assert.rejects(() => api.update('abc', {}), /服务器处理失败/)
})

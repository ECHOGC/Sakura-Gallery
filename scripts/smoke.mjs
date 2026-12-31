// Run only in the disposable Compose project started by CI, never on a live gallery.
import { readFile } from 'node:fs/promises'
import { parseEnv } from 'node:util'
import assert from 'node:assert/strict'

if (process.env.SAKURA_DISPOSABLE_TEST !== 'yes') throw new Error('Requires an empty disposable test project')
const { APP_PASSWORD: password } = parseEnv(await readFile(new URL('../.env', import.meta.url), 'utf8'))
const origin = 'http://127.0.0.1:3001'
const base = origin + '/api/'
const get = (url, options) => fetch(url, { redirect: 'error', signal: AbortSignal.timeout(12000), ...options })
const root = await get(origin)
assert.equal(root.status, 200)
const html = await root.text()
assert.match(html, /id="root"/)
assert.equal(html.includes(password), false)
const entry = html.match(/src="(\/assets\/[^"]+\.js)"/)
assert.ok(entry)
assert.equal((await get(origin + entry[1])).status, 200)
assert.equal((await get(base + 'health')).status, 200)
assert.equal((await get(base + 'photos')).status, 401)
const headers = { 'Content-Type': 'application/json', Origin: origin }
const session = async headers => (await (await get(base + 'session', { headers })).json()).authenticated
assert.equal(await session(headers), false)
const login = await get(base + 'session', { method: 'POST', headers, body: JSON.stringify({ password }) })
assert.equal(login.status, 200)
assert.equal((await login.json()).authenticated, true)
const cookie = login.headers.get('set-cookie').split(';')[0]
const auth = { ...headers, cookie }
assert.equal(await session(auth), true)
const empty = await get(base + 'photos', { headers: auth })
assert.equal(empty.status, 200)
if ((await empty.json()).length !== 0) throw new Error('Expected a fresh database')
const url = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const sample = {
  id: '1730000000000123', timestamp: 1730000000000, url, x: 0, y: 0, z: 0, rotZ: 0, width: 1, height: 1,
  analysis: JSON.stringify({ mimeType: 'image/png', text: 'Test pixel 🌸' }), analyzing: false
}
const upload = await get(base + 'photos', { method: 'POST', headers: auth, body: JSON.stringify(sample) })
assert.equal(upload.status, 201)
const [photo] = await (await get(base + 'photos', { headers: auth })).json()
assert.equal(photo.id, sample.id)
assert.equal(photo.analysis, sample.analysis)
assert.equal(photo.url, '/api/photos/' + sample.id + '/media')
assert.equal((await get(origin + photo.url)).status, 401)
assert.equal(photo.previews, true)
const previewPath = base + 'photos/' + sample.id + '/preview'
assert.equal((await get(previewPath)).status, 401)
const preview = await get(previewPath, { headers: auth })
assert.equal(preview.status, 200)
assert.equal(preview.headers.get('content-type'), 'image/webp')
assert.match(preview.headers.get('cache-control'), /no-store/)
assert.equal(Buffer.from(await preview.arrayBuffer()).subarray(8, 12).toString(), 'WEBP')
const content = await get(origin + photo.url, { headers: { cookie } })
assert.equal(content.status, 200)
const bytes = Buffer.from(url.split(',')[1], 'base64')
assert.deepEqual(Buffer.from(await content.arrayBuffer()), bytes)
for (const [range, first, last] of [['7-16', 7, 16], ['-4', bytes.length - 4, bytes.length - 1]]) {
  const partial = await get(origin + photo.url, { headers: { cookie, Range: 'bytes=' + range } })
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('content-range'), 'bytes ' + first + '-' + last + '/' + bytes.length)
  assert.deepEqual(Buffer.from(await partial.arrayBuffer()), bytes.subarray(first, last + 1))
}
const endpoint = base + 'photos/' + sample.id
const conditional = revision => ({ ...auth, 'If-Match': '"' + revision + '"' })
let revision = photo.revision
assert.match(revision, /^[\w-]{43}$/)
const change = async deletedAt => {
  const analysis = JSON.stringify({ ...JSON.parse(sample.analysis), isFavorite: true, deletedAt })
  const body = JSON.stringify({ analysis, analyzing: false })
  const saved = await get(endpoint, { method: 'PUT', headers: conditional(revision), body })
  assert.equal(saved.status, 200)
  revision = (await saved.json()).revision
  assert.equal((await get(endpoint, { method: 'PUT', headers: conditional(photo.revision), body })).status, 412)
}
const remove = () => get(endpoint, { method: 'DELETE', headers: conditional(revision) })
await change(Date.now())
assert.equal((await get(endpoint, { method: 'DELETE', headers: conditional(photo.revision) })).status, 412)
await change(null)
const updated = await (await get(base + 'photos', { headers: auth })).json()
assert.equal(JSON.parse(updated[0].analysis).isFavorite, true)
assert.equal((await remove()).status, 409)
await change(Date.now())
assert.equal((await remove()).status, 200)
assert.equal((await get(origin + photo.url, { headers: auth })).status, 404)
assert.equal((await get(previewPath, { headers: auth })).status, 404)
const logout = await get(base + 'session', { method: 'DELETE', headers: auth })
assert.equal(logout.status, 200)
assert.equal((await logout.json()).authenticated, false)
assert.equal(await session(auth), false)
assert.equal((await get(base + 'photos', { headers: auth })).status, 401)
console.log('Fresh deployment, session lifecycle and media round trip passed.')

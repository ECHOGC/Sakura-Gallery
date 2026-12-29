import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { normalizePhoto } from '../src/gallery.js'
import { settings } from '../src/preferences.js'

// Render to strings through Vite's in-process JSX loader. No browser,
// listening port, account or running gallery is required.
test('untrusted photo text cannot add active HTML, links or third-party images', async t => {
  const vite = await createServer({ appType: 'custom', server: { middlewareMode: true, hmr: false, watch: null } })
  t.after(() => vite.close())
  const { default: Detail } = await vite.ssrLoadModule('/src/Detail.jsx')
  const { MapView, LocationEditor } = await vite.ssrLoadModule('/src/MapView.jsx')
  const photo = normalizePhoto({
    id: 'preview',
    analysis: JSON.stringify({
      text: '<img src=x onerror="bad">\n\n[链接](https://invalid.example) ![外链](https://invalid.example/x.png)\n\n**测试描述**',
      mimeType: 'image/jpeg', manualLat: 0, manualLng: 0
    })
  })
  const detail = renderToStaticMarkup(createElement(Detail, { photo, albums: settings().albums, aiEnabled: true }))
  assert.match(detail, /<strong>测试描述<\/strong>/)
  assert.match(detail, /AI 生成描述/)
  assert.doesNotMatch(detail, /invalid\.example|onerror=|<iframe|<script/i)

  for (const [component, props] of [[MapView, { photos: [photo] }], [LocationEditor, { meta: photo.meta }]]) {
    const html = renderToStaticMarkup(createElement(component, props))
    assert.match(html, /同意并开启地图/)
    assert.doesNotMatch(html, /tile\.openstreetmap|<iframe/i)
  }
})

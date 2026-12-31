import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { chromium } from 'playwright-core'
import { createApp } from '../backend/app.js'
import { readConfig } from '../backend/config.js'

// Standalone, synthetic and loopback-only. No .env, real DB, external image,
// installed browser profile, library credentials or remote service is needed.
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const rows = Array.from({ length: 10001 }, (_, i) => ({
  id: 'fixture-' + i, timestamp: Date.UTC(2026, 11, 30 - Math.floor(i / 50)), analyzing: 0,
  analysis: JSON.stringify({ text: i % 100 ? String(i) : 'findme', isPrivate: i === 10000, mimeType: 'image/png',
    manualLat: 0, manualLng: 0, albums: ['3d-wall-default'] })
}))
const images = new Map(rows.map(row => [row.id, row]))
let originals = 0
let updates = 0
const write = Promise.withResolvers()
const db = {
  async execute(sql, args = []) {
    if (sql.startsWith('SELECT id,')) return [args.length ? [{ ...images.get(args[0]) }] : rows]
    if (sql.startsWith('SELECT IF(OCTET_LENGTH(')) return [[{ source: png, id: args[1] }]]
    if (sql.startsWith('SELECT LEFT(')) {
      originals++
      return [[{ prefix: png, tail: png.slice(-4), encodedSize: png.length, timestamp: images.get(args[0]).timestamp }]]
    }
    if (sql.startsWith('SELECT SUBSTRING(')) return [[{ chunk: Buffer.from(png.slice(args[0] - 1, args[0] - 1 + args[1])) }]]
    if (sql.startsWith('UPDATE ')) {
      updates++
      await write.promise
      const row = images.get(args[4])
      if (row.analysis !== args[6]) return [{ affectedRows: 0 }]
      row.analysis = args[1]
      row.analyzing = args[3]
      return [{ affectedRows: 1 }]
    }
    throw Error('Unexpected fixture query')
  }
}

const password = randomBytes(20).toString('hex')
const config = readConfig({ APP_PASSWORD: password, COOKIE_SECURE: 'false' })
const server = createApp({ db, config, registerAI: () => {} }).listen(0, '127.0.0.1')
await once(server, 'listening')
let browser
try {
  const origin = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : 'chrome' })
  const ctx = await browser.newContext({ viewport: { width: 1380, height: 900 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  const errors = []
  let expectMap = false
  ctx.on('page', page => page.on('pageerror', err => errors.push(err.message)))
  await ctx.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === origin) return route.continue()
    if (expectMap && url.origin === 'https://tile.openstreetmap.org') {
      return route.fulfill({ contentType: 'image/png', body: Buffer.from(png.split(',')[1], 'base64') })
    }
    errors.push('Unexpected remote request')
    return route.abort()
  })
  ctx.setDefaultTimeout(10000)
  const page = await ctx.newPage()
  const button = name => page.getByRole('button', { name, exact: true })
  const tile = pos => page.locator('.tile[data-position="' + pos + '"]')
  const key = code => page.keyboard.press(code)
  const visible = selector => page.locator(selector).first().waitFor()
  const waitFocus = value => page.waitForFunction(v => document.activeElement?.dataset.position === v, String(value))
  const hide = () => page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.goto(origin)
  await page.locator('[name=password]').fill(password)
  await button('进入图库').click()
  await visible('.tile img.ready')
  assert.equal(originals, 0, 'the grid requested originals')
  assert.ok(await page.locator('.tile').count() < 160)
  assert.equal(await page.locator('.subbar span').first().textContent(), '10000 项')
  await tile(0).focus()
  await key('End')
  await waitFocus(9999)
  await key('Enter')
  await visible('.picture-plane[aria-busy=false]')
  await key('f')
  await key('ArrowRight')
  await visible('.reel button[aria-current][aria-label="查看第 1 项"]')
  await button('放大').click()
  assert.equal(await page.locator('.photo-scale').textContent(), '1.25×')
  await key('0')
  await button('播放幻灯片').click()
  await button('暂停幻灯片').waitFor()
  await hide()
  await button('播放幻灯片').waitFor()
  await page.getByLabel('幻灯片间隔').selectOption('3')
  await button('播放幻灯片').click()
  await visible('.reel button[aria-current][aria-label="查看第 2 项"]')
  await button('暂停幻灯片').click()
  assert.ok(await page.locator('.reel nav button').count() <= 9)
  await key('Escape')
  await key('Escape')
  await waitFocus(1)
  await key('/')
  await page.getByRole('searchbox').fill('FindMe')
  await page.locator('.subbar').getByText('100 项', { exact: true }).waitFor()
  await key('Escape')
  await key('Escape')
  await button('批量操作').click()
  await tile(0).click()
  await tile(4).click({ modifiers: ['Shift'] })
  assert.equal(await page.locator('.tile.selected').count(), 5)
  await button('典藏').click()
  await button('本项完成后停止').click()
  await button('即将停止').waitFor()
  write.resolve()
  await page.getByText(/未处理 4 项/).waitFor()
  assert.equal(updates, 1)
  await button('关闭通知').click()
  await page.locator('.timeline').evaluate(el => { el.scrollTop = el.scrollHeight * .62 })
  await visible('.tile[data-position^="62"]')
  await button('大图视图').click()
  await visible('.tile[data-position^="62"]')
  await page.setViewportSize({ width: 360, height: 740 })
  await visible('.tile[data-position^="62"]')
  assert.equal(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth), true)
  await page.locator('.tile').nth(3).focus()
  await key('Home')
  await waitFocus(0)
  await key('Enter')
  await button('全屏看图').click()
  await visible('.reel nav button[aria-current]')
  assert.equal(await page.locator('.viewer').evaluate(el => el.scrollWidth <= el.clientWidth), true)
  await key('Escape')
  await key('Escape')
  await page.setViewportSize({ width: 1380, height: 900 })
  await page.getByRole('button', { name: /探索 3D 墙/ }).click()
  await visible('.wall-card')
  assert.equal(await page.locator('.wall-card').count(), 36)
  await button('下一页').click()
  const deck = page.locator('.wall-card')
  const next = await deck.nth(1).locator('img').getAttribute('src')
  await deck.first().click()
  await visible('.picture-plane[aria-busy=false]')
  await key('ArrowRight')
  await visible('.picture-plane[aria-busy=false]')
  assert.equal(await page.locator('img[alt=影像原图]').getAttribute('src'), next.replace('/preview', '/media'))
  await key('Escape')
  await button('世界足迹').click()
  await visible('.map-list button')
  assert.equal(await page.locator('.map-list button').count(), 36)
  assert.equal(await page.locator('.leaflet-container').count(), 0)
  expectMap = true
  await button('同意并开启地图').click()
  await visible('.map-group')
  assert.equal(await page.locator('.map-group').textContent(), '10000')
  await page.locator('.map-group').click()
  await page.getByRole('button', { name: /此处 10000 项/ }).waitFor()
  await button('关闭地图').click()
  await button('系统控制台').click()
  await button('选择图库壁纸').click()
  assert.equal(await page.locator('.popup button[aria-label^=设为背景]').count(), 24)
  await key('Escape')
  const pin = String(100000 + randomBytes(3).readUIntBE(0, 3) % 900000)
  await page.getByLabel('新 PIN', { exact: true }).fill(pin)
  await page.getByLabel('确认新 PIN').fill(pin)
  await button('开启视觉锁').click()
  await button('更新视觉锁').waitFor()
  await button('隐私空间').click()
  const unlock = async () => {
    await page.getByLabel('视觉锁 PIN', { exact: true }).fill(pin)
    await button('解锁').click()
  }
  await unlock()
  await tile(0).click()
  await button('编辑描述').click()
  const editor = page.locator('textarea')
  await editor.fill('unsaved draft')
  await hide()
  await visible('dialog.privacy-curtain')
  await key('Escape')
  assert.equal(await editor.isVisible(), false)
  await unlock()
  await editor.waitFor()
  assert.equal(await editor.inputValue(), 'unsaved draft')
  // Simulate another device committing after this tab loaded the photo.
  rows[10000].analysis = JSON.stringify({ isPrivate: true, text: 'another device' })
  await button('保存描述').click()
  await button('复制草稿').waitFor()
  assert.equal(await editor.inputValue(), 'unsaved draft')
  assert.equal(JSON.parse(rows[10000].analysis).text, 'another device')
  const other = await ctx.newPage()
  await other.goto(origin)
  await other.getByRole('button', { name: '退出登录' }).click()
  await visible('.login')
  assert.equal(await page.locator('.tile, .viewer, textarea').count(), 0)
  assert.deepEqual(errors, [])
  console.log('Desktop, mobile, viewer, privacy, edit collision and logout checks passed.')
} finally {
  write.resolve()
  await browser?.close()
  server.close()
  server.closeAllConnections()
}

import { chromium } from 'playwright-core'
import { PNG } from 'pngjs'
import jsQR from 'jsqr'
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { randomBytes, createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { deviceLabel } from './device.js'

const android =
  'Mozilla/5.0 (Linux; Android 14; Pixel) Chrome/130.0 Mobile Safari/537.36'
for (const [userAgent, maxTouchPoints, expected] of [
  [android, 5, 'Android phone'],
  ['Linux; Android 13', 5, 'Android device'],
  ['Macintosh', 5, 'iPad'],
  ['Macintosh', 0, 'Mac'],
  ['iPhone', 5, 'iPhone'],
  ['X11; Linux x86_64', 0, 'Linux PC'],
  ['Linux', 5, 'Device'],
  ['Windows NT', 0, 'Windows PC'],
])
  assert.equal(deviceLabel({ userAgent, maxTouchPoints }), expected)

let browser
async function page(mobile = false) {
  const p = await browser.newPage({
    viewport: mobile
      ? { width: 390, height: 844 }
      : { width: 1366, height: 860 },
    deviceScaleFactor: mobile ? 2 : 1,
    ...(mobile ? { userAgent: android, hasTouch: true, isMobile: true } : {}),
  })
  p.setDefaultTimeout(12000)
  p.on('pageerror', (err) => console.error(err))
  return p
}
const click = (p, name) =>
  p.getByRole('button', { name, exact: true }).first().click()
async function transfer(from, to, buffer) {
  await from.setInputFiles('#picker', {
    name: 'test.bin',
    mimeType: 'application/octet-stream',
    buffer,
  })
  await click(from, 'Send file')
  await click(to, 'Accept')
  const download = to.waitForEvent('download')
  await to.locator('.item').first().locator('.save').click()
  const file = await download
  assert.equal(file.suggestedFilename(), 'test.bin')
  assert.ok((await readFile(await file.path())).equals(buffer))
  await from
    .getByText(/^Delivered/)
    .first()
    .waitFor()
  console.log(buffer.length, 'bytes verified')
}
for (const path of process.env.ROUTES?.split(',') || [
  'default',
  'direct',
  'relay',
]) {
  // Let two isolated profiles sharing a machine exchange host candidates even
  // when multicast name resolution is unavailable. Never change user settings.
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args:
      path === 'direct'
        ? ['--disable-features=WebRtcHideLocalIpsWithMdns']
        : [],
  })
  try {
    const a = await page()
    const b = await page(true)
    if (path === 'relay')
      await b.addInitScript(() => {
        window.RTCPeerConnection = undefined
        window.WebSocket = class extends WebSocket {
          send(data) {
            if (typeof data !== 'string') window.activeConnection = this
            return super.send(data)
          }
        }
      })
    await a.goto('http://localhost:' + (process.env.PORT || 3030) + '/')
    await a.waitForSelector('#code svg')
    await a.evaluate(() => document.fonts.ready)
    const box = await a.locator('#code').boundingBox()
    const qr = PNG.sync.read(
      await a.screenshot({
        clip: { x: box.x - 20, y: box.y - 20, width: 230, height: 230 },
      }),
    )
    const url = jsQR(new Uint8ClampedArray(qr.data), qr.width, qr.height)?.data
    assert.ok(url, 'QR failed')
    await b.goto(url)
    await b.waitForSelector('#name:visible')
    await a.getByText('Android phone connected').waitFor()
    const mode = await b.getAttribute('#name', 'title')
    console.log('paired', mode)
    if (path !== 'default')
      assert.equal(
        mode,
        path === 'relay' ? 'Encrypted local relay' : 'Direct WebRTC connection',
      )
    await b.screenshot({ path: '/tmp/tossfox-mobile.png' })
    await click(a, 'Send text or link')
    const note = 'https://example.org/test?a=b & <b>hello</b> 🦊'
    await a.fill('#draft', note)
    await click(a, 'Send text')
    await b.getByText(note, { exact: true }).waitFor()
    await b.evaluate(() => {
      document.execCommand = (action) => {
        window.copied = document.activeElement.value
        return action === 'copy'
      }
    })
    await click(b, 'Copy')
    assert.equal(await b.evaluate(() => window.copied), note)
    await click(b, 'Dismiss')
    if (path === 'relay') {
      await remembered(a, b)
      await folders(a, b)
    }
    if (path === 'direct' || path === 'relay') await controls(a, b, path)
    await transfer(a, b, randomBytes(3210321))
    await transfer(b, a, randomBytes(525001))
    await transfer(a, b, Buffer.alloc(0))
    await a.setInputFiles('#picker', {
      name: 'skip.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('ignore'),
    })
    await click(a, 'Send file')
    await click(b, 'Decline')
    await a.getByText(/^Not accepted/).waitFor()
    await a.setInputFiles(
      '#picker',
      ['one', 'two'].map((name) => ({
        name,
        mimeType: 'text/plain',
        buffer: Buffer.from(name),
      })),
    )
    await click(a, 'Send files')
    if (path !== 'default') await click(b, 'Accept all')
    for (const name of ['one', 'two']) {
      await b.getByText(name, { exact: true }).waitFor()
      if (path === 'default') await click(b, 'Accept')
      await b
        .locator('.item')
        .filter({ hasText: name })
        .locator('.save')
        .waitFor()
    }
    if (path === 'relay') {
      await b.evaluate(() => {
        const original = IDBObjectStore.prototype.add
        IDBObjectStore.prototype.add = function (...args) {
          IDBObjectStore.prototype.add = original
          throw new DOMException('Out of storage', 'QuotaExceededError')
        }
      })
      await chooseLarge(a, 35)
      await click(b, 'Accept')
      await a.getByText(/^Couldn’t save on receiver/).waitFor()
      await b.getByText(/^Storage unavailable/).waitFor()
      await transfer(a, b, randomBytes(1003))
    }
    if (path === 'relay') {
      await click(a, 'Devices')
      await click(a, 'Forget')
      await b.getByText('Disconnected', { exact: true }).waitFor()
      for (const p of [a, b])
        assert.equal(
          await p.evaluate(
            () =>
              JSON.parse(localStorage.getItem('tossfox.devices')).saved.length,
          ),
          0,
        )
    } else await click(a, 'Disconnect')
    await click(a, 'New pairing')
    await a.waitForSelector('#code svg')
    await a.close()
    await b.close()
  } finally {
    await browser.close()
  }
}

async function controls(a, b, path) {
  const count = 205
  async function start() {
    await chooseLarge(a, count)
    await click(b, 'Accept')
    if (path === 'direct') await click(a, 'Pause')
    else
      await a
        .getByRole('button', { name: 'Pause', exact: true })
        .dispatchEvent('click')
    await b
      .getByText(/^Paused/)
      .first()
      .waitFor()
  }
  await start()
  await click(path === 'direct' ? a : b, 'Cancel')
  for (const p of [a, b])
    await p
      .getByText(/^Canceled/)
      .first()
      .waitFor()
  if (path === 'relay' && !process.env.LARGE_RELAY) return
  await start()
  let before
  if (path === 'relay') {
    // Interrupt from inside the receiver to avoid automation scheduling
    // delays allowing the whole download to finish before the cut.
    await b.evaluate(() => {
      const progress = document.querySelector('progress')
      window.interruption = new Promise((resolve) => {
        const observer = new MutationObserver(() => {
          if (progress.value < 10 * 1024 * 1024) return
          observer.disconnect()
          window.activeConnection.close()
          resolve(progress.value)
        })
        observer.observe(progress, {
          attributes: true,
          attributeFilter: ['value'],
        })
      })
    })
    await click(a, 'Resume')
    before = await b.evaluate(() => window.interruption)
    await a.getByText('Reconnecting…').waitFor({ timeout: 18000 })
  } else {
    await click(a, 'Resume')
    await b.waitForFunction(
      () => document.querySelector('progress')?.value > 4 * 1024 * 1024,
    )
    before = await b
      .locator('progress')
      .first()
      .evaluate((p) => p.value)
    await b.context().setOffline(true)
    await a.getByText('Reconnecting…').waitFor({ timeout: 18000 })
    await b.context().setOffline(false)
  }
  assert.ok(before > 0 && before < count * 1024 * 1024)
  await a
    .locator('#name')
    .filter({ hasText: / connected$/ })
    .waitFor({ timeout: 25000 })
  assert.ok(
    (await b
      .locator('progress')
      .first()
      .evaluate((p) => p.value)) >= before,
  )
  console.log('Reconnected after', before, 'bytes')
  await b.locator('.item').first().locator('.save').waitFor({ timeout: 120000 })
  const download = b.waitForEvent('download')
  await b.locator('.item').first().locator('.save').click()
  const actual = createHash('sha256')
  for await (const chunk of createReadStream(await (await download).path()))
    actual.update(chunk)
  const expected = createHash('sha256')
  for (let i = 0; i < count; i++) expected.update(Buffer.alloc(1024 * 1024, i))
  assert.equal(actual.digest('hex'), expected.digest('hex'))
  const remaining = await b.evaluate(
    () =>
      new Promise((resolve) => {
        const req = indexedDB.open('tossfox-staging')
        req.onsuccess = () => {
          const db = req.result
          const total = db.transaction('parts').objectStore('parts').count()
          total.onsuccess = () => {
            resolve(total.result)
            db.close()
          }
        }
      }),
  )
  assert.equal(remaining, 0)
  console.log(count, 'MiB download verified, staging empty')
}

async function chooseLarge(a, count) {
  await a.evaluate((count) => {
    const data = new DataTransfer()
    const parts = Array.from(
      { length: count },
      (_, i) => new Blob([new Uint8Array(1024 * 1024).fill(i)]),
    )
    data.items.add(new File(parts, 'video.bin'))
    const picker = document.querySelector('#picker')
    picker.files = data.files
    picker.dispatchEvent(new Event('change'))
  }, count)
  await click(a, 'Send file')
}

async function remembered(a, b) {
  await click(b, 'Devices')
  await b.fill('#alias', 'Pocket')
  await click(b, 'Save')
  await a.getByText('Pocket connected').waitFor()
  await click(a, 'Remember device')
  await click(b, 'Just once')
  await a.getByText('Device was not saved.').waitFor()
  await click(a, 'Remember device')
  await click(b, 'Remember')
  await a.locator('#pending').waitFor({ state: 'hidden' })
  await b.reload()
  await b.getByText('Mac connected').waitFor({ timeout: 20000 })
  await a.getByText('Pocket connected').waitFor()
  await Promise.all([a.reload(), b.reload()])
  await a.getByText('Pocket connected').waitFor({ timeout: 20000 })
  await b.getByText('Mac connected').waitFor()
  console.log('mutual pairing and automatic reconnection verified')
}
async function folders(a, b) {
  const root = await mkdtemp(tmpdir() + '/tf-test-')
  try {
    await mkdir(root + '/Album/Nested', { recursive: true })
    await writeFile(root + '/Album/a.txt', 'first')
    await writeFile(root + '/Album/Nested/a.txt', 'second')
    await a.setInputFiles('#folder', root + '/Album')
    await click(a, 'Send file')
    await click(b, 'Accept')
    const download = b.waitForEvent('download')
    await b.locator('.item').first().locator('.save').click()
    const result = await download
    assert.equal(result.suggestedFilename(), 'Album.zip')
    const file = await result.path()
    for (const [name, content] of [
      ['Album/a.txt', 'first'],
      ['Album/Nested/a.txt', 'second'],
    ]) {
      assert.equal(
        execFileSync('unzip', ['-p', file, name]).toString(),
        content,
      )
    }
    console.log('folder download and nested contents verified')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

// Run against npm start. Real browser exits, distinct profiles, and a
// counted binary channel ensure that a progress-bar jump alone cannot pass.
import { chromium, webkit, firefox } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { checkpoint } from './protocol.js'

const root = await mkdtemp(tmpdir() + '/tossfox-resume-')
const url = 'http://localhost:' + (process.env.PORT || 3030)
const profiles = []
const click = (p, name) =>
  p.getByRole('button', { name, exact: true }).first().click()
async function open(name, engine = 'chrome') {
  const profile = await { chrome: chromium, webkit, firefox }[
    engine
  ].launchPersistentContext(
    root + '/' + name,
    engine === 'chrome' ? { channel: 'chrome' } : {},
  )
  profiles.push(profile)
  const p = profile.pages()[0] || (await profile.newPage())
  p.setDefaultTimeout(30000)
  p.on('pageerror', (e) => console.error(e))
  await p.addInitScript(() => {
    window.RTCPeerConnection = undefined
    window.sent = 0
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      // LAN relay frames have a type, 24-byte nonce and 16-byte tag.
      if (data instanceof Uint8Array && data[0] === 1)
        window.sent += data.byteLength - 41
      return send.call(this, data)
    }
  })
  return p
}
async function pair() {
  const a = await open('sender')
  const b = await open('receiver', process.env.PEER)
  await a.goto(url)
  await a.waitForSelector('#code svg')
  await a.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (v) => {
          window.pairLink = v
        },
      },
    }),
  )
  await a.click('#copy')
  await b.goto(
    url + '/' + (await a.evaluate(() => new URL(window.pairLink).hash)),
  )
  for (const p of [a, b]) await p.waitForSelector('#name:visible')
  return [a, b]
}
async function close() {
  await Promise.all(profiles.splice(0).map((p) => p.close()))
}
async function offer(a, b, buffer) {
  await a.setInputFiles('#picker', {
    name: 'same.bin',
    mimeType: 'application/octet-stream',
    buffer,
  })
  await a.click('#send')
  await click(b, 'Accept')
}
async function stored(b) {
  return b.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('tossfox-staging')
        request.onerror = () => reject(request.error)
        request.onsuccess = () => {
          const db = request.result
          const q = db.transaction('parts').objectStore('parts').getAllKeys()
          q.onsuccess = () => {
            db.close()
            resolve(q.result.length)
          }
        }
      }),
  )
}
try {
  for (const changed of [false, true]) {
    const bytes = randomBytes(24 * checkpoint + 55)
    let [a, b] = await pair()
    await a.evaluate(() => {
      const observer = new MutationObserver(() => {
        if (document.querySelector('progress')?.value < 2 * 1024 * 1024) return
        const pause = [...document.querySelectorAll('.item button')].find(
          (b) => b.textContent === 'Pause',
        )
        if (pause) {
          observer.disconnect()
          pause.click()
        }
      })
      observer.observe(document.querySelector('#transfers'), {
        subtree: true,
        attributes: true,
        attributeFilter: ['value'],
      })
    })
    await offer(a, b, bytes)
    await b.getByText(/^Paused/).waitFor()
    const saved = ((await stored(b)) - 1) * checkpoint
    assert.ok(saved >= 2 * checkpoint && saved < bytes.length)
    await close()
    if (changed) bytes[checkpoint + 1] ^= 1
    ;[a, b] = await pair()
    await offer(a, b, bytes)
    const download = b.waitForEvent('download')
    await b.click('.save')
    assert.ok((await readFile(await (await download).path())).equals(bytes))
    const sent = await a.evaluate(() => window.sent)
    assert.equal(sent, changed ? bytes.length : bytes.length - saved)
    assert.equal(await stored(b), 0)
    console.log({ changed, saved, sent, verified: bytes.length })
    await offer(a, b, bytes)
    await b.waitForFunction(
      () => document.querySelector('progress')?.value >= 524288,
    )
    await click(b, 'Cancel')
    await a.getByText(/^Canceled/).waitFor()
    assert.equal(await stored(b), 0)
    await close()
  }
} finally {
  await close()
  await rm(root, { recursive: true, force: true })
}

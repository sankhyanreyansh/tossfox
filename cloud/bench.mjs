import { chromium, firefox, webkit } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const password = randomBytes(24).toString('hex')
const relay = spawn('.wrangler/test-turn', [], {
  env: {
    TEST_PASSWORD: password,
    DELAY_MS: process.env.DELAY_MS || '0',
    DROP_EVERY: process.env.DROP_EVERY || '0',
  },
})
relay.stderr.pipe(process.stderr)
const browsers = []
try {
  const address = (await once(relay.stdout, 'data'))[0].toString().trim()
  const pages = []
  for (const name of ['chrome', process.env.PEER || 'chrome']) {
    const browser = await { chrome: chromium, firefox, webkit }[name].launch(
      name === 'chrome'
        ? { channel: 'chrome' }
        : name === 'firefox'
          ? {
              firefoxUserPrefs: {
                'media.peerconnection.ice.loopback': true,
                'media.peerconnection.ice.no_host': false,
              },
            }
          : {},
    )
    browsers.push(browser)
    const page = await browser.newPage({ ignoreHTTPSErrors: true })
    page.setDefaultTimeout(18000)
    page.on('pageerror', (err) => console.log(name, err.message))
    await page.addInitScript(
      ({ address, password, ws }) => {
        const PC = window.RTCPeerConnection
        if (ws || !PC) {
          window.RTCPeerConnection = undefined
          return
        }
        window.RTCPeerConnection = class extends PC {
          constructor() {
            super({
              iceTransportPolicy: 'relay',
              iceServers: [
                {
                  urls: 'turn:' + address,
                  username: 'test',
                  credential: password,
                },
              ],
            })
            window.pc = this
          }
        }
      },
      { address, password, ws: !!process.env.WS },
    )
    pages.push(page)
  }
  const [a, b] = pages
  await a.goto('https://127.0.0.1:8787')
  await a.waitForSelector('#code svg')
  await a.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (v) => (window.link = v) },
    }),
  )
  await a.click('#copy')
  await b.goto(await a.evaluate(() => window.link))
  await b.waitForSelector('#name:visible').catch(async (e) => {
    for (const p of pages)
      console.log(
        await p.evaluate(() => [
          document.body.innerText,
          window.pc?.iceConnectionState,
        ]),
      )
    throw e
  })
  await a.waitForSelector('#name:visible')
  console.log(
    'paired',
    process.env.PEER || 'chrome',
    await b.textContent('#path'),
  )
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const video = Boolean(process.env.VIDEO)
    const buffer = video
      ? await readFile('.wrangler/receiver-check.mp4')
      : randomBytes(Number(process.env.BYTES || 150000))
    await from.setInputFiles('#picker', {
      name: video ? 'receiver-check.mp4' : 'bench.bin',
      mimeType: video ? 'video/mp4' : 'application/octet-stream',
      buffer,
    })
    await from.click('#send')
    const accept = to.getByRole('button', { name: 'Accept', exact: true })
    await accept.waitFor()
    const start = Date.now()
    await accept.click()
    if (process.env.SWITCH) {
      const action = from
        .locator('.item button:visible')
        .filter({ hasText: 'Try encrypted relay' })
      await action.click({ timeout: 45000 })
      await to.waitForFunction(
        () =>
          document.querySelector('#path').textContent === 'Encrypted web relay',
      )
      console.log(
        'Switched during slow transfer after',
        Date.now() - start,
        'ms',
      )
    }
    const outcome = to.locator('.item').first()
    await outcome
      .locator('.save')
      .or(outcome.getByText(/Storage unavailable|Interrupted|Canceled/))
      .first()
      .waitFor({ timeout: 120000 })
    assert.ok(
      await outcome.locator('.save').isVisible(),
      await outcome.innerText(),
    )
    const elapsed = Date.now() - start
    console.log(
      buffer.length,
      'bytes',
      elapsed,
      'ms',
      Math.round(buffer.length / elapsed),
      'kB/s',
    )
    const download = to.waitForEvent('download')
    await to.click('.save')
    assert.ok((await readFile(await (await download).path())).equals(buffer))
    console.log('verified')
    if (process.env.SWITCH || video) break
  }
} finally {
  relay.kill()
  for (const b of browsers) await b.close()
}

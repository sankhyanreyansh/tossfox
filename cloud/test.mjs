import { expired, inviteTTL } from './invite.js'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { credentials, stun } from './ice.js'
import WebSocket from 'ws'
const origin = 'https://127.0.0.1:8787'
const fake = { TURN_KEY_ID: 'id', TURN_KEY_API_TOKEN: 'server-only' }
assert.deepEqual(await credentials({}), stun)
assert.deepEqual(
  await credentials(fake, async () => new Response('', { status: 500 })),
  stun,
)
const servers = await credentials(fake, async (url, { body, headers }) => {
  assert.equal(headers.Authorization, 'Bearer server-only')
  assert.equal(JSON.parse(body).ttl, 300)
  assert.ok(url.endsWith('/id/credentials/generate-ice-servers'))
  return Response.json({
    iceServers: [
      {
        urls: [
          'turns:turn.cloudflare.com:443?transport=tcp',
          'turn:turn.cloudflare.com:53',
          'turn:other.com:443',
        ],
        username: 'user',
        credential: 'key',
      },
    ],
  })
})
assert.deepEqual(servers[1].urls, [
  'turns:turn.cloudflare.com:443?transport=tcp',
])
const wsUrl =
  origin.replace('https:', 'wss:') +
  '/pair/host/' +
  randomBytes(16).toString('hex')
const wrong = new WebSocket(wsUrl, {
  rejectUnauthorized: false,
  origin: 'https://invalid.example',
})
wrong.on('unexpected-response', (req, res) => {
  assert.equal(res.statusCode, 403)
  res.resume()
})
await once(wrong, 'unexpected-response')
console.log('credential and origin checks passed')
const password = randomBytes(24).toString('hex')
const relay = spawn('.wrangler/test-turn', [], {
  env: { TEST_PASSWORD: password },
})
relay.stderr.pipe(process.stderr)
let browser
try {
  const addr = (await once(relay.stdout, 'data'))[0].toString().trim()
  browser = await chromium.launch({
    channel: 'chrome',
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
  })
  for (const mode of ['direct', 'relay']) {
    const pages = await Promise.all(
      [1, 2].map(async () => {
        const p = await browser.newPage({ ignoreHTTPSErrors: true })
        p.setDefaultTimeout(16000)
        p.on('pageerror', (err) => console.error(err))
        p.on('console', (m) => {
          if (m.type() === 'error') console.log(m.text())
        })
        await p.addInitScript(
          ({ mode, password, addr }) => {
            window.RTCPeerConnection = class extends RTCPeerConnection {
              constructor(config) {
                if (
                  !config.iceServers[0]?.urls[0]?.startsWith(
                    'stun:stun.cloudflare.com',
                  )
                )
                  throw Error('Missing STUN')
                super(
                  mode === 'relay'
                    ? {
                        iceTransportPolicy: 'relay',
                        iceServers: [
                          {
                            urls: 'turn:' + addr,
                            username: 'test',
                            credential: password,
                          },
                        ],
                      }
                    : { iceServers: [] },
                )
                window.pc = this
              }
            }
          },
          { mode, password, addr },
        )
        return p
      }),
    )
    const [a, b] = pages
    const response = await a.goto(origin)
    assert.ok(response.headers()['content-security-policy'])
    assert.ok(!(await a.locator('body').innerText()).includes('local preview'))
    await a.waitForSelector('#code svg')
    await a.evaluate(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: async (value) => (window.testLink = value) },
      }),
    )
    await a.click('#copy')
    const link = await a.evaluate(() => window.testLink)
    assert.ok(link.startsWith(origin + '/#'))
    await b.goto(link)
    await a.waitForSelector('#name:visible')
    await b.waitForSelector('#name:visible')
    assert.equal(
      await a.textContent('#verification'),
      await b.textContent('#verification'),
    )
    assert.match(await a.textContent('#verification'), /^\d{6}$/)
    const label = mode === 'relay' ? 'TURN relay' : 'Direct WebRTC'
    await a.waitForFunction(
      (label) => document.querySelector('#path').textContent === label,
      label,
    )
    console.log(label, 'confirmed by RTC stats')
    const outsider = await browser.newPage({ ignoreHTTPSErrors: true })
    await outsider.goto(link)
    await outsider
      .getByText(/expired or already in use/)
      .waitFor({ timeout: 8000 })
    await outsider.close()
    await a.click('#remember')
    await b.click('#allow')
    await a.waitForSelector('#pending', { state: 'hidden' })
    await b.reload()
    await b.waitForSelector('#name:visible')
    await a.waitForSelector('#name:visible')
    await b.context().setOffline(true)
    await a.getByText('Reconnecting…').waitFor()
    await b.context().setOffline(false)
    await a.waitForFunction(() =>
      document.querySelector('#name').textContent.endsWith(' connected'),
    )
    for (const [from, to] of [
      [a, b],
      [b, a],
    ]) {
      const buffer = randomBytes(1024 * 1024 + 99)
      await from.setInputFiles('#picker', {
        name: 'check.bin',
        mimeType: 'application/octet-stream',
        buffer,
      })
      await from.click('#send')
      await to.getByRole('button', { name: 'Accept', exact: true }).click()
      const downloading = to.waitForEvent('download')
      await to.click('.save')
      const file = await downloading
      assert.ok((await readFile(await file.path())).equals(buffer))
    }
    console.log(mode, 'saved reconnection and two-way download checks passed')
    await a.close()
    await b.close()
  }
} finally {
  relay.kill()
  await browser?.close()
}

const state = { role: 'host', created: 100 }
assert.ok(!expired(state, 99 + inviteTTL))
assert.ok(expired(state, 100 + inviteTTL))
assert.ok(!expired({ ...state, paired: true }, 100 + inviteTTL))
console.log('invitation expiration boundary verified')

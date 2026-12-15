// Only target an isolated, local Worker with the relay kill switch enabled.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const origin = 'https://127.0.0.1:8791'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
})
try {
  const pages = await Promise.all(
    [1, 2].map(() => browser.newPage({ ignoreHTTPSErrors: true })),
  )
  const [a, b] = pages
  const health = await (await a.request.get(origin + '/health')).json()
  assert.equal(health.meteredRelay, false)
  await a.goto(origin)
  await a.waitForSelector('#code svg')
  await a.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (v) => (window.link = v) },
    }),
  )
  await a.click('#copy')
  await b.goto(await a.evaluate(() => window.link))
  for (const p of pages)
    await p.waitForFunction(
      () => document.querySelector('#path').textContent === 'Direct WebRTC',
    )
  console.log('Direct WebRTC remains available')
  await a.click('#deviceSettings')
  await a.click('#changeRoute')
  for (const p of pages) {
    await p
      .getByText(/Relay budget exhausted/)
      .first()
      .waitFor({ timeout: 9000 })
      .catch(async (e) => {
        console.log(
          await p.evaluate(() =>
            ['path', 'waiting', 'name', 'notice'].map(
              (id) => document.getElementById(id)?.textContent,
            ),
          ),
        )
        throw e
      })
  }
  console.log('Both devices received the limit message')
} finally {
  await browser.close()
}

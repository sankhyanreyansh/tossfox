import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
const local = process.env.LOCAL === '1'
const url = local
  ? 'https://127.0.0.1:8787'
  : process.env.LIVE === '1'
    ? 'https://tossfox.com'
    : 'https://tossfox.reyanshsankhyan-dev.workers.dev'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
})
try {
  const pages = await Promise.all(
    [1, 2].map(() => browser.newPage({ ignoreHTTPSErrors: local })),
  )
  const [a, b] = pages
  const health = await (await a.request.get(url + '/health')).json()
  console.log(health)
  assert.equal(health.turnConfigured, false)
  assert.equal(health.meteredRelay, true)
  const errors = []
  for (const p of pages) {
    p.on('pageerror', (e) => console.log(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().split('/pair/')[0])
    })
  }
  for (const p of pages) p.on('pageerror', (e) => errors.push(e.message))
  await a.goto(url)
  await a.waitForSelector('#code svg')
  await a.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (v) => (window.link = v) },
    }),
  )
  await a.click('#copy')
  await b.goto(await a.evaluate(() => window.link))
  async function check(path) {
    for (const p of pages)
      await p
        .waitForFunction(
          (expected) =>
            document.querySelector('#path').textContent === expected,
          path,
        )
        .catch(async (e) => {
          for (const q of pages)
            console.log(
              await q.evaluate(() =>
                ['path', 'waiting', 'name', 'notice'].map(
                  (id) => document.getElementById(id)?.textContent,
                ),
              ),
            )
          throw e
        })
    console.log('Confirmed on both devices', path)
  }
  async function change(p, path) {
    await p.click('#deviceSettings')
    await p.click('#changeRoute')
    await check(path)
  }
  await check('Direct WebRTC')
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const buffer = randomBytes(from === a ? 5200000 : 150000)
    await from.setInputFiles('#picker', {
      name: 'test.bin',
      mimeType: 'application/octet-stream',
      buffer,
    })
    await from.click('#send')
    if (from === a)
      await from.evaluate(() => {
        const observer = new MutationObserver(() => {
          const pause = Array.from(document.querySelectorAll('button')).find(
            (el) => el.textContent === 'Pause',
          )
          if (pause) {
            observer.disconnect()
            pause.click()
          }
        })
        observer.observe(document.body, { childList: true, subtree: true })
      })
    await to.getByRole('button', { name: 'Accept', exact: true }).click()
    if (from === a) {
      const resume = from.getByRole('button', { name: 'Resume', exact: true })
      await resume.waitFor()
      await change(from, 'Encrypted web relay')
      await resume.click()
    }
    const download = to.waitForEvent('download')
    await to.click('.save')
    assert.ok((await readFile(await (await download).path())).equals(buffer))
    console.log('Verified download', buffer.length)
  }
  await change(b, 'Direct WebRTC')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

import { webkit, chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import assert from 'node:assert/strict'
const chrome = process.env.PEER === 'chrome'
const browser = process.env.PERSIST
  ? await webkit.launchPersistentContext('')
  : await (chrome ? chromium : webkit).launch(
      chrome ? { channel: 'chrome' } : {},
    )
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => console.log(e.message))
  await page.route('https://localhost/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<a download="test.mp4">Save file</a>',
    }),
  )
  const source = await readFile('storage.js', 'utf8')
  await page.route('https://localhost/storage.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: source }),
  )
  await page.goto('https://localhost/')
  const size = Number(process.env.MIB || 40) * 2 ** 20 + 777
  const chunk = 4 * 2 ** 20
  const hash = createHash('sha256')
  for (let n = 0; n < size; n += chunk)
    hash.update(Buffer.alloc(Math.min(chunk, size - n), n / chunk))
  const expected = hash.digest('hex')
  await page.evaluate(
    async ({ size, chunk }) => {
      const { destination } = await import('/storage.js')
      const writer = await destination({ size, name: 'test.mp4' }, true)
      for (let n = 0; n < size; n += chunk)
        await writer.write(
          new Blob([new Uint8Array(Math.min(chunk, size - n)).fill(n / chunk)]),
        )
      document.querySelector('a').href = await writer.finish()
    },
    { size, chunk },
  )
  if (size > 32 * 2 ** 20) {
    const remaining = await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('tossfox-staging')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const db = open.result
            const count = db.transaction('parts').objectStore('parts').count()
            count.onerror = () => reject(count.error)
            count.onsuccess = () => {
              db.close()
              resolve(count.result)
            }
          }
        }),
    )
    assert.equal(remaining, 0, 'Temporary records must be removed before Save')
  }
  console.log('Prepared', size)
  await page.evaluate(async () => {
    const { destination, cleanExpired } = await import('/storage.js')
    const key = 'a'.repeat(64)
    const file = { name: 'partial', size: 1048576 }
    const first = await destination(file, false, key)
    const block = new Blob([new Uint8Array(524288).fill(17)])
    await first.write(block)
    const second = await destination(file, false, key)
    if (second.offset !== block.size) throw Error('Missing checkpoint')
    await first.abort().catch(() => {})
    await second.restore({
      update(bytes) {
        if (bytes.some((b) => b !== 17)) throw Error('Wrong bytes')
      },
    })
    await second.abort(true)
    const clock = Date.now
    try {
      Date.now = () => clock() + 86400001
      await cleanExpired()
    } finally {
      Date.now = clock
    }
    const third = await destination(file, false, key)
    if (third.offset) throw Error('Saved progress should have expired')
    await third.abort()
  })
  console.log('Ownership and expiry verified')
  for (let i = 0; i < 2; i++) {
    const event = page.waitForEvent('download')
    await page.click('a')
    const download = await event
    const actual = createHash('sha256')
    for await (const piece of createReadStream(await download.path()))
      actual.update(piece)
    assert.equal(actual.digest('hex'), expected)
    console.log('Download verified', i + 1)
  }
} finally {
  await browser.close()
}

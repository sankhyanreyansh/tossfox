import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { guides } from './guides.js'

for (const live of [true, false]) {
  const dir = live ? 'dist-live' : 'dist'
  const read = (path) => readFile(dir + path, 'utf8')
  test(
    dir + ' has the correct crawl policy and a complete sitemap',
    async () => {
      const robots = await read('/robots.txt')
      assert.equal(robots.includes('Sitemap:'), live)
      assert.equal(
        (await read('/_headers')).includes('X-Robots-Tag: noindex'),
        !live,
      )
      const xml = await read('/sitemap.xml')
      const urls = Array.from(
        xml.matchAll(/<loc>(.*?)<\/loc>/g),
        (m) => new URL(m[1]),
      )
      assert.equal(new Set(urls.map((u) => u.pathname)).size, guides.length + 4)
      const titles = new Set(),
        descriptions = new Set()
      for (const url of urls) {
        const config = JSON.parse(await readFile('wrangler.live.json', 'utf8'))
        assert.ok((await read('/llms.txt')).includes(url.href))
        assert.equal(url.origin, 'https://' + config.routes[0].pattern)
        const html = await read(url.pathname + 'index.html')
        assert.equal(html.includes('noindex'), !live)
        assert.ok(html.includes('rel="canonical" href="' + url.href + '"'))
        const schema = JSON.parse(
          html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1],
        )
        assert.equal(schema.url, url.href)
        if (url.pathname === '/guides/') {
          const items = schema.mainEntity.itemListElement
          assert.equal(items.length, guides.length)
          for (const { url: guideUrl } of items) {
            assert.ok(
              html.includes('href="' + new URL(guideUrl).pathname + '"'),
            )
            assert.ok(urls.some((u) => u.href === guideUrl))
          }
        } else if (url.pathname.startsWith('/guides/')) {
          assert.equal(schema.breadcrumb.itemListElement.at(-1).item, url.href)
          assert.ok(!html.includes('href="' + url.pathname + '"'))
        }
        assert.equal(html.includes('/app.js'), url.pathname === '/')
        assert.equal(html.match(/<h1>/g)?.length, 1)
        titles.add(html.match(/<title>(.*?)<\/title>/)[1])
        descriptions.add(html.match(/name="description" content="([^"]+)"/)[1])
        assert.match(
          html,
          /property="og:image" content="https:\/\/[^"]+\/share.png"/,
        )
        for (const [, target] of html.matchAll(/(?:src|href)="(\/[^"]*)"/g)) {
          await access(
            dir + target + (target.endsWith('/') ? 'index.html' : ''),
          )
        }
      }
      assert.equal(titles.size, urls.length)
      assert.equal(descriptions.size, urls.length)
      const image = await readFile(dir + '/share.png')
      assert.equal(image.readUInt32BE(16), 1200)
      assert.equal(image.readUInt32BE(20), 630)
    },
  )
}

// Render the existing brand assets with the same typefaces as the app.
// Run after npm run build when refreshing the committed PNGs.
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  const root = 'https://artwork.invalid/'
  await page.route(root + '**', async (route) => {
    const file = new URL(route.request().url()).pathname.slice(1)
    if (
      ![
        'style.css',
        'fox.svg',
        'flight.svg',
        'inter.woff2',
        'manrope.woff2',
      ].includes(file)
    )
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html>',
      })
    return route.fulfill({ path: 'dist/' + file })
  })

  await page.goto(root + 'index.html')
  await page.setContent(`<base href="${root}"><link rel="stylesheet" href="style.css">
    <style>
    body {background:#fff6ec;overflow:hidden; padding:76px 80px; font-family:Manrope}
    .logo{font-size:51px;letter-spacing:-3px;gap:15px}
    .logo img{width:76px}
    h1 {font-size:92px;line-height:1.05;letter-spacing:-5.5px;margin:75px 0 0;z-index:1}
    span {color:#e54c09}
    .flight {position:absolute;width:860px;right:-119px;top:71px;mask-image:linear-gradient(to right,transparent 26%,black 42%)}
    p {font:500 32px Inter;letter-spacing:-1px;margin-top:48px;color:#655a53}
    </style>
    <div class="logo"><img src="fox.svg">TossFox</div>
    <h1>Send files<br><span>across devices.</span></h1>
    <p>Scan a QR code. No app or account needed.</p>
    <img class="flight" src="flight.svg">`)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: 'site/share.png' })
  for (const size of [180, 48]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(
      `<body style="margin:0;background:${size === 180 ? '#fff6ec' : 'transparent'};display:grid;place-items:center"><img width="${size === 180 ? 142 : 48}" src="${root}fox.svg"></body>`,
    )
    await page.screenshot({
      path: 'site/icon-' + size + '.png',
      omitBackground: true,
    })
  }
} finally {
  await browser.close()
}

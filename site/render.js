import { policies } from './policies.js'
import { mkdir, writeFile, readFile, copyFile } from 'node:fs/promises'
import { guides } from './guides.js'

const repo = 'https://github.com/sankhyanreyansh/tossfox'
const logo = '<a class="logo" href="/"><img src="/fox.svg" alt="">TossFox</a>'
const start = '<a class="primary launch" href="/">Open TossFox</a>'
const footer = `<footer><a href="/guides/" target="_blank" rel="noopener">Transfer guides</a><a href="${repo}" target="_blank" rel="noopener noreferrer">GitHub</a><a href="/privacy/" target="_blank" rel="noopener">Privacy</a><a href="/terms/" target="_blank" rel="noopener">Terms</a></footer>`
const pathFor = (g) => '/guides/' + g.slug + '/'
const links = (items) =>
  `<ul class="directory">${items.map((g) => `<li><a href="${pathFor(g)}">${g.label}<span aria-hidden="true">→</span></a></li>`).join('')}</ul>`
const escape = (s) =>
  s.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
function metadata(origin, path, title, description, live) {
  const url = origin + path
  const socialOrigin = live
    ? origin
    : 'https://tossfox.reyanshsankhyan-dev.workers.dev'
  const schema = {
    '@context': 'https://schema.org',
    url,
    inLanguage: 'en',
    name: title,
    description,
    ...(path === '/'
      ? {
          '@type': 'WebApplication',
          name: 'TossFox',
          sameAs: repo,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Any',
          browserRequirements: 'JavaScript and WebSockets',
          license: 'https://www.gnu.org/licenses/agpl-3.0.html',
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        }
      : {
          '@type': path === '/guides/' ? 'CollectionPage' : 'WebPage',
          isPartOf: { '@type': 'WebSite', name: 'TossFox', url: origin + '/' },
        }),
  }
  if (path === '/guides/') {
    schema.mainEntity = {
      '@type': 'ItemList',
      itemListElement: guides.map((g, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: g.title,
        url: origin + pathFor(g),
      })),
    }
  } else if (path.startsWith('/guides/')) {
    schema.breadcrumb = {
      '@type': 'BreadcrumbList',
      itemListElement: [
        ['TossFox', '/'],
        ['Transfer guides', '/guides/'],
        [title.split(' | ')[0], path],
      ].map(([name, href], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name,
        item: origin + href,
      })),
    }
  }
  return `<title>${escape(title)}</title>
 <meta name="description" content="${escape(description)}">
 <meta name="theme-color" content="#faf9f7">
 ${live ? '' : '<meta name="robots" content="noindex, nofollow">'}
 <link rel="canonical" href="${url}">
 <link rel="icon" type="image/png" sizes="48x48" href="/icon-48.png">
 <link rel="icon" type="image/svg+xml" href="/fox.svg">
 <link rel="apple-touch-icon" href="/icon-180.png">
 <link rel="preload" href="/manrope.woff2" as="font" type="font/woff2" crossorigin>
 <meta property="og:type" content="website">
 <meta property="og:site_name" content="TossFox">
 <meta property="og:url" content="${socialOrigin}${path}">
 <meta property="og:title" content="${escape(title)}">
 <meta property="og:description" content="${escape(description)}">
 <meta property="og:image" content="${socialOrigin}/share.png">
 <meta property="og:image:width" content="1200">
 <meta property="og:image:height" content="630">
 <meta property="og:image:alt" content="TossFox — Send files across devices">
 <meta name="twitter:card" content="summary_large_image">
 <script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`
}
function layout(head, content) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 ${head}<link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/guides.css"></head>
 <body class="reading"><header>${logo}${start}</header><main>${content}</main>${footer}</body></html>`
}
function article(g) {
  const overview = g.choices
    ? `<dl class="choices">${g.choices.map(([name, reason]) => `<div><dt>${name}</dt><dd>${reason}</dd></div>`).join('')}</dl>
       <p class="byline">Published by TossFox · Reviewed <time datetime="2026-12-17">December 17, 2026</time>. Based on product documentation and how each tool handles sharing.</p>`
    : `<ol class="steps">${g.steps.map(([title, body]) => `<li><h2>${title}</h2><p>${body}</p></li>`).join('')}</ol>
       ${start}`
  return `<article><a class="back" href="/guides/">← Transfer guides</a>
 <h1>${g.title}</h1><p class="intro">${g.intro}</p>
 ${overview}
 <section>${g.notes.map(([title, body]) => `<h2>${title}</h2><p>${body}</p>`).join('')}</section>
 <section><h2>Related guides</h2>${links(g.related.map((i) => guides[i]))}</section></article>`
}
export async function renderSite({ dir, live, origin, app }) {
  // Public IndexNow ownership file, served only by the production host.
  if (live && origin === 'https://tossfox.com') {
    const key = '49511eec884fc9d91da5b0e9b9fd41b3'
    await writeFile(dir + '/' + key + '.txt', key)
  }
  await favicon(dir)
  const head = (...args) => metadata(origin, ...args, live)
  const home = app
    .replace(
      /<title>.*?<\/title>\s*<link rel="icon".*?\/>/,
      head(
        '/',
        'TossFox — Send files between devices with a QR code',
        'Transfer files, folders and text between phones and computers in your browser. Pair by QR code or private link. No account or app install required.',
      ),
    )
    .replace(
      'Drop files here',
      'Drop files here<span class="sr"> to transfer between devices</span>',
    )
    .replace('</main>', `</main>${footer}`)
    .replace(
      'Check that both screens show the same code.',
      'Compare these digits with the other person to verify the pairing.',
    )
    .replace(
      '<body>',
      '<body class="transfer"><noscript>Enable JavaScript to pair devices and transfer files.</noscript>',
    )
  await writeFile(dir + '/index.html', home)
  for (const file of ['icon-48.png', 'icon-180.png', 'share.png', 'guides.css'])
    await copyFile('site/' + file, dir + '/' + file)
  const pages = [
    ...policies,
    [
      '/guides/',
      'File transfer guides and comparisons | TossFox',
      'Compare PairDrop, LocalSend, Google Drive and TossFox. Find steps for Android, Mac, iPhone and Windows, QR pairing and large file transfers.',
      `<article><div class="mast"><h1>Transfer guides</h1><img src="/flight.svg" alt=""></div>
      <p class="intro">Moving a file now? Pick your devices below. If the other person will download later, start with the Google Drive comparison.</p>
      ${links(guides.filter((g) => !g.choices))}
      <section><h2>Compare file sharing tools</h2>${links(guides.filter((g) => g.choices))}</section></article>`,
    ],
    ...guides.map((g) => [
      pathFor(g),
      g.title + ' | TossFox',
      g.intro,
      article(g),
    ]),
  ]
  for (const [path, title, desc, body] of pages) {
    await mkdir(dir + path, { recursive: true })
    await writeFile(
      dir + path + 'index.html',
      layout(head(path, title, desc), body),
    )
  }
  await writeFile(
    dir + '/404.html',
    layout(
      '<title>Page not found | TossFox</title><meta name="robots" content="noindex">',
      '<article><h1>Page not found</h1><p>Check the address or open TossFox to start a new transfer.</p></article>',
    ),
  )
  const headers = await readFile('cloud/_headers', 'utf8')
  await writeFile(
    dir + '/_headers',
    headers.trimEnd() + (live ? '\n' : '\n  X-Robots-Tag: noindex, nofollow\n'),
  )
  await writeFile(
    dir + '/robots.txt',
    'User-agent: *\nDisallow: /pair/\nDisallow: /health\n' +
      (live ? 'Sitemap: ' + origin + '/sitemap.xml\n' : ''),
  )
  await writeFile(
    dir + '/llms.txt',
    [
      '# TossFox',
      '',
      '> Open-source browser file transfer for two online devices. Pair by QR code or private link without an account or app installation.',
      '',
      'Files travel over WebRTC or an encrypted web relay. The web relay has a shared 1 GiB connection allowance including overhead and daily and monthly quotas. Direct transfers depend on device resources. Both tabs must be open for data to move. After closing a tab, reconnect and send and accept the same file within 24 hours to reuse verified progress if the receiving browser retained it. There is no offline download link.',
      '',
      '## Resources',
      '',
      '- [Transfer files](' + origin + '/)',
      ...pages.map(
        ([path, title, description]) =>
          '- [' +
          title.split(' | ')[0] +
          '](' +
          origin +
          path +
          ') — ' +
          description,
      ),
      '- [Source and self-hosting](' + repo + ')',
      '',
    ].join('\n'),
  )
  const urls = ['/', ...pages.map(([path]) => path)]
  await writeFile(
    dir + '/sitemap.xml',
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      urls
        .map((path) => '<url><loc>' + origin + path + '</loc></url>')
        .join('\n') +
      '\n</urlset>\n',
  )
}

// Legacy favicon requests use the same 48px PNG in an ICO container.
async function favicon(dir) {
  const png = await readFile('site/icon-48.png')
  const header = Buffer.alloc(22)
  header[2] = header[4] = header[10] = 1
  header[6] = header[7] = 48
  header[12] = 32
  header.writeUInt32LE(png.length, 14)
  header.writeUInt32LE(header.length, 18)
  await writeFile(dir + '/favicon.ico', Buffer.concat([header, png]))
}

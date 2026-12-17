import { renderSite } from './site/render.js'
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild'
await mkdir('dist', { recursive: true })
for (const asset of ['style.css', 'flight.svg', 'fox.svg'])
  await copyFile('public/' + asset, 'dist/' + asset)
for (const font of ['inter', 'manrope'])
  await copyFile(
    'node_modules/@fontsource-variable/' +
      font +
      '/files/' +
      font +
      '-latin-wght-normal.woff2',
    'dist/' + font + '.woff2',
  )
await build({
  entryPoints: ['client.js'],
  bundle: true,
  minify: true,
  define: { TOSSFOX_EDGE: 'true' },
  outfile: 'dist/app.js',
})

const html = (await readFile('public/index.html', 'utf8'))
  .replace('open on this Wi-Fi.', 'open online.')
  .replace(
    'Connect both devices to the same trusted Wi-Fi.',
    'Open TossFox on both devices. They can be on different networks.',
  )
  .replace(
    'Only share it',
    'Unopened links expire in 10 minutes. Only share it',
  )
  .replace(
    /Files travel directly when possible\.[\s\S]*?sensitive files\./,
    'Files travel over WebRTC or an encrypted, usage-limited web relay. TossFox adjusts speed and can switch routes automatically. Choose a route in Devices to override it. Direct connections can reveal your IP address to the other device. Check the code in Devices with the other person before sending.',
  )
if (html.includes('local preview')) throw Error('Review production copy')

// Keep the production domain separate from the default workers.dev preview.
const config = JSON.parse(await readFile('wrangler.jsonc', 'utf8'))
const domain = 'tossfox.com'
const production = {
  ...config,
  name: 'tossfox-live',
  assets: { ...config.assets, directory: './dist-live' },
  workers_dev: false,
  routes: [
    { pattern: domain, custom_domain: true },
    { pattern: 'www.' + domain, custom_domain: true },
  ],
  vars: { ...config.vars, CANONICAL_HOST: domain },
}
// Redirect plain HTTP before serving any production route or asset.
production.assets.run_worker_first = true
await writeFile('wrangler.live.json', JSON.stringify(production, null, 2))

const notices = [await readFile('LICENSE', 'utf8')]
for (const path of [
  'qrcode/license',
  'dijkstrajs/LICENSE.md',
  '@noble/hashes/LICENSE',
  'tweetnacl/LICENSE',
  'client-zip/LICENSE.txt',
  '@fontsource-variable/inter/LICENSE',
  '@fontsource-variable/manrope/LICENSE',
]) {
  notices.push(path + '\n' + (await readFile('node_modules/' + path, 'utf8')))
}
await writeFile('dist/licenses.txt', notices.join('\n\n'))

await mkdir('dist-live', { recursive: true })
for (const file of [
  'style.css',
  'flight.svg',
  'fox.svg',
  'inter.woff2',
  'manrope.woff2',
  'licenses.txt',
  'app.js',
]) {
  await copyFile('dist/' + file, 'dist-live/' + file)
}
for (const live of [false, true]) {
  await renderSite({
    dir: live ? 'dist-live' : 'dist',
    live,
    origin: 'https://' + domain,
    app: html,
  })
}

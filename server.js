import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { WebSocketServer } from 'ws'
import { build } from 'esbuild'

const port = Number(process.env.PORT || 3030)
const interfaces = networkInterfaces()
const local = Object.values(interfaces)
  .flat()
  .filter((i) => !i.internal && i.family === 'IPv4')
const lan =
  process.env.LAN_IP ||
  local.find((i) => interfaces.en0?.includes(i))?.address ||
  local.find((i) =>
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
  )?.address ||
  '127.0.0.1'

const bundle = await build({
  entryPoints: ['client.js'],
  bundle: true,
  write: false,
  minify: true,
})
const assets = new Map([
  ['/app.js', ['text/javascript', bundle.outputFiles[0].contents]],
])
for (const [name, type] of Object.entries({
  'index.html': 'text/html',
  'style.css': 'text/css',
  'fox.svg': 'image/svg+xml',
  'flight.svg': 'image/svg+xml',
})) {
  assets.set(name === 'index.html' ? '/' : '/' + name, [
    type,
    readFileSync('public/' + name),
  ])
}
for (const family of ['inter', 'manrope']) {
  assets.set('/' + family + '.woff2', [
    'font/woff2',
    readFileSync(
      'node_modules/@fontsource-variable/' +
        family +
        '/files/' +
        family +
        '-latin-wght-normal.woff2',
    ),
  ])
}
const server = createServer((req, res) => {
  const asset = assets.get(req.url.split('?')[0])
  if (!asset) return res.writeHead(404).end()
  res.writeHead(200, {
    'Content-Type': asset[0],
    'Cache-Control': 'no-store',
    'Content-Security-Policy':
      "default-src 'self'; connect-src 'self' ws: wss:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(asset[1])
})

const rooms = new Map()
const ws = new WebSocketServer({
  server,
  path: '/pair',
  maxPayload: 65536,
  verifyClient: ({ origin, req }) => origin === 'http://' + req.headers.host,
})
ws.on('connection', (socket, req) => {
  let id, room
  socket.alive = true
  socket.on('error', () => socket.terminate())
  socket.on('pong', () => (socket.alive = true))
  socket.on('message', (data, binary) => {
    if (!binary && data.toString() === '?') return socket.send('!')
    if (!room) {
      const match = /^(host|join|left|right):([a-f0-9]{32})$/.exec(
        data.toString(),
      )
      if (!match) return socket.close(4000)
      id = match[2]
      if (match[1] === 'left' || match[1] === 'right') {
        const side = match[1] === 'left' ? 'host' : 'guest'
        const found = rooms.get(id) || {}
        if (found[side]) return socket.close(4001)
        room = found
        room[side] = socket
        rooms.set(id, room)
        if (room.host && room.guest) {
          room.host.send('paired')
          room.guest.send('paired')
        }
      } else if (match[1] === 'host') {
        if (rooms.has(id)) return socket.close(4001)
        room = { host: socket }
        rooms.set(id, room)
        const address = req.socket.localAddress
        const ip = local.some((i) => i.address === address) ? address : lan
        socket.send('ready:http://' + ip + ':' + port)
      } else {
        const found = rooms.get(id)
        if (!found?.host || found.guest) return socket.close(4002)
        room = found
        room.guest = socket
        socket.send('paired')
        room.host.send('paired')
      }
      return
    }
    const peer = room.host === socket ? room.guest : room.host
    if (!peer || !binary || peer.bufferedAmount > 4 * 1024 * 1024)
      return socket.close(4003)
    peer.send(data)
  })
  socket.on('close', (code) => {
    if (!room || rooms.get(id) !== room) return
    rooms.delete(id)
    const peer = room.host === socket ? room.guest : room.host
    peer?.close(code === 4010 ? 4010 : 4004)
  })
})
setInterval(() => {
  for (const s of ws.clients) {
    if (!s.alive) s.terminate()
    else {
      s.alive = false
      s.ping()
    }
  }
}, 5000).unref()
server.listen(port, '0.0.0.0', () =>
  console.log(
    'TossFox   http://localhost:' +
      port +
      '   Wi-Fi   http://' +
      lan +
      ':' +
      port,
  ),
)

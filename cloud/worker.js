import { DurableObject } from 'cloudflare:workers'
import { block, charge, pairLimit, reserve } from './budget.js'
import { credentials, stun } from './ice.js'

import { expired, inviteTTL } from './invite.js'
function turnEnabled(env) {
  return (
    env.ENABLE_TURN === 'true' &&
    env.DISABLE_TURN !== 'true' &&
    Boolean(env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN)
  )
}
const reject = (status) =>
  new Response(null, { status, headers: { 'Cache-Control': 'no-store' } })
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (env.CANONICAL_HOST && url.hostname === 'www.' + env.CANONICAL_HOST) {
      url.protocol = 'https:'
      url.hostname = env.CANONICAL_HOST
      return Response.redirect(url.href, 308)
    }
    if (
      url.protocol !== 'https:' &&
      !['localhost', '127.0.0.1'].includes(url.hostname)
    ) {
      url.protocol = 'https:'
      return Response.redirect(url.href, 308)
    }
    if (url.pathname === '/health')
      return Response.json(
        {
          ok: true,
          turnConfigured: turnEnabled(env),
          meteredRelay: env.DISABLE_RELAY !== 'true',
        },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    const match = /^\/pair\/(host|join|left|right)\/([0-9a-f]{32})$/.exec(
      url.pathname,
    )
    if (!match)
      return url.pathname.startsWith('/pair/')
        ? reject(404)
        : env.ASSETS.fetch(request)
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return reject(426)
    if (request.headers.get('Origin') !== url.origin) return reject(403)
    const { success } = await env.PAIR_LIMIT.limit({
      key: request.headers.get('CF-Connecting-IP') || 'local',
    })
    if (!success) return reject(429)
    const group = ['host', 'join'].includes(match[1]) ? 'invite' : 'saved'
    return env.ROOMS.getByName(group + ':' + match[2]).fetch(request)
  },
}

function refused(code) {
  const [client, server] = Object.values(new WebSocketPair())
  server.accept()
  server.close(code, 'Unavailable')
  return new Response(null, { status: 101, webSocket: client })
}

// A reserved object in this namespace serializes quota reservations.
// Its name is unreachable from the public room routing scheme.
export class PairRoom extends DurableObject {
  reserveCredit(kind) {
    return this.ctx.storage.transactionSync(() =>
      reserve(this.ctx.storage.kv, kind),
    )
  }
  async grant(kind) {
    try {
      return await this.env.ROOMS.getByName('budget-v1').reserveCredit(kind)
    } catch {
      return false
    }
  }
  constructor(ctx, env) {
    super(ctx, env)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('?', '!'))
  }
  fetch(request) {
    const url = new URL(request.url)
    const role = url.pathname.split('/')[2]
    const existing = this.ctx.getWebSockets().filter((s) => s.readyState === 1)
    const peer = existing[0]
    const state = peer?.deserializeAttachment()
    if (existing.length >= 2 || state?.role === role || state?.paired)
      return refused(role === 'join' ? 4002 : 4001)
    if (role === 'join' && (!peer || expired(state))) return refused(4002)
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    const meta = {
      role,
      created: Date.now(),
      paired: !!peer,
      count: 0,
      bytes: 0,
      session: state?.session || crypto.randomUUID(),
    }
    server.serializeAttachment(meta)
    if (role === 'host') {
      server.send('ready:' + url.origin)
      this.ctx.storage.setAlarm(Date.now() + inviteTTL)
    }
    if (peer) {
      peer.serializeAttachment({ ...state, paired: true })
      this.ctx.waitUntil(this.start(peer, server))
    }
    return new Response(null, { status: 101, webSocket: client })
  }
  async start(a, b) {
    const enabled = turnEnabled(this.env) && (await this.grant('turn'))
    const [left, right] = enabled
      ? await Promise.all([credentials(this.env), credentials(this.env)])
      : [stun, stun]
    if (a.readyState !== 1 || b.readyState !== 1) return
    const session = a.deserializeAttachment().session
    a.send('ice:' + JSON.stringify({ session, servers: left }))
    b.send('ice:' + JSON.stringify({ session, servers: right }))
    a.send('paired')
    b.send('paired')
  }
  async alarm() {
    for (const s of this.ctx.getWebSockets()) {
      const m = s.deserializeAttachment()
      if (expired(m)) s.close(4008, 'Expired')
    }
  }
  peer(ws) {
    const { session } = ws.deserializeAttachment()
    return this.ctx
      .getWebSockets()
      .find(
        (s) =>
          s !== ws &&
          s.readyState === 1 &&
          s.deserializeAttachment().session === session,
      )
  }
  webSocketMessage(ws, data) {
    if (
      !(data instanceof ArrayBuffer) ||
      data.byteLength < 41 ||
      data.byteLength > 65536
    )
      return ws.close(4003, 'Invalid message')
    // Preserve ordering while waiting for credit. Limit queued work even
    // if a peer ignores the application's acknowledgement window.
    this.waiting = (this.waiting || 0) + 1
    if (this.waiting > 800) {
      this.waiting--
      return ws.close(4003, 'Backpressure')
    }
    this.work = (this.work || Promise.resolve())
      .then(() => this.forward(ws, data))
      .catch(() => {
        if (ws.readyState === 1) ws.close(4011, 'Relay unavailable')
      })
      .finally(() => {
        this.waiting--
      })
    return this.work
  }
  async forward(ws, data) {
    if (ws.readyState !== 1) return
    const state = ws.deserializeAttachment()
    const peer = this.peer(ws)
    if (!peer || !state.paired || !(data instanceof ArrayBuffer))
      return ws.close(4003, 'Invalid message')
    const cost = charge(data.byteLength)
    const type = new Uint8Array(data)[0]
    if (type === 0) {
      if (
        data.byteLength > 16384 ||
        ++state.count > 160 ||
        (state.bytes += data.byteLength) > 128 * 1024
      )
        return ws.close(4003, 'Signaling limit')
    } else {
      if (type !== 1 && type !== 2) return ws.close(4003, 'Invalid frame')
      const other = peer.deserializeAttachment()
      const day = Math.floor(Date.now() / 86400000)
      if (
        this.env.DISABLE_RELAY === 'true' ||
        (state.charged || 0) + (other.charged || 0) + cost > pairLimit
      )
        return ws.close(4011, 'Relay limit')
      if (
        this.day !== day ||
        this.session !== state.session ||
        this.credit < cost
      ) {
        if (!(await this.grant('relay'))) return ws.close(4011, 'Relay limit')
        this.day = day
        this.session = state.session
        this.credit = block
      }
      this.credit -= cost
      state.charged = (state.charged || 0) + cost
    }
    ws.serializeAttachment(state)
    peer.send(data)
  }
  webSocketClose(ws, code) {
    this.peer(ws)?.close(
      [4010, 4011, 4003].includes(code) ? code : 4004,
      'Peer left',
    )
  }
  webSocketError(ws) {
    this.webSocketClose(ws, 4004)
  }
}

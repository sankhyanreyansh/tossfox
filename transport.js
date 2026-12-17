import { charge, pairLimit } from './cloud/budget.js'
import nacl from 'tweetnacl'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'

const edge = typeof TOSSFOX_EDGE !== 'undefined' && TOSSFOX_EDGE
const encoder = new TextEncoder()
const decoder = new TextDecoder()

export function dial({
  saved,
  label,
  invite,
  ready,
  pairing,
  connected,
  received,
  closed,
  pathChanged,
  preferRelay,
  trial,
}) {
  const host = saved ? saved.host : !invite
  const token = saved?.secret || invite || bytesToHex(nacl.randomBytes(16))
  const key = sha256(hexToBytes(token))
  const room = bytesToHex(sha256(key)).slice(0, 32)
  const role = saved ? (host ? 'left' : 'right') : host ? 'host' : 'join'
  const url = new URL(
    '/pair' + (edge ? '/' + role + '/' + room : ''),
    location.href,
  )
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  const socket = new WebSocket(url)
  let iceServers = [],
    sendKey = key,
    receiveKey = key,
    outSeq = 0,
    inSeq = 0,
    statsTimer
  function configure(data) {
    const { session, servers } = JSON.parse(data.slice(4))
    connectionID = session
    iceServers = servers
    const derive = (direction) =>
      sha256
        .create()
        .update(key)
        .update(encoder.encode(session + '/' + direction))
        .digest()
    sendKey = derive(host ? 'host' : 'guest')
    receiveKey = derive(host ? 'guest' : 'host')
  }
  let outbound,
    inbound,
    connectionID,
    credit = pairLimit
  async function inspectPath() {
    if (stopped || !pc) return
    try {
      const stats = await pc.getStats()
      const entries = Array.from(stats.values())
      const transport = entries.find((v) => v.selectedCandidatePairId)
      const pair =
        stats.get(transport?.selectedCandidatePairId) ||
        entries.find(
          (v) =>
            v.type === 'candidate-pair' &&
            v.nominated &&
            v.state === 'succeeded',
        )
      const local = stats.get(pair?.localCandidateId),
        remote = stats.get(pair?.remoteCandidateId)
      if (!stopped && local && remote)
        pathChanged(
          [local, remote].some((c) => c.candidateType === 'relay')
            ? 'TURN relay'
            : 'Direct WebRTC',
          pair.currentRoundTripTime,
          local.relayProtocol,
        )
    } catch {
      /* Some browsers withhold candidate information. */
    }
  }
  socket.binaryType = 'arraybuffer'
  let pc,
    channel,
    timeout,
    route,
    peer,
    stopped = false
  const keys = nacl.box.keyPair()
  let contact,
    handshake,
    lastDirect = Date.now(),
    lastSeen = Date.now()
  const heartbeat = setInterval(() => {
    if (Date.now() - lastSeen > 15000 && !document.hidden)
      return close('No response')
    if (socket.readyState === WebSocket.OPEN) socket.send('?')
    if (route === 'direct' && channel.readyState === 'open') {
      if (Date.now() - lastDirect > 15000) return close('Channel interrupted')
      channel.send('?')
    }
  }, 3000)

  function signal(message) {
    if (stopped || socket.readyState !== WebSocket.OPEN) return
    const type =
      message instanceof Uint8Array
        ? 1
        : edge && message.type === 'data'
          ? 2
          : 0
    const nonce = nacl.randomBytes(24)
    if (edge) nonce[4] = type
    if (edge) new DataView(nonce.buffer).setUint32(0, outSeq++)
    const data =
      message instanceof Uint8Array
        ? message
        : encoder.encode(JSON.stringify(message))
    const box = nacl.secretbox(data, nonce, edge && type ? outbound : sendKey)
    const packet = new Uint8Array(25 + box.length)
    packet[0] = type
    packet.set(nonce, 1)
    packet.set(box, 25)
    if (edge && type) credit -= charge(packet.byteLength)
    socket.send(packet)
  }

  function close(reason, deliberate = false, relayDenied = false) {
    if (stopped) return
    stopped = true
    clearTimeout(timeout)
    clearInterval(heartbeat)
    clearInterval(statsTimer)
    clearTimeout(handshake)
    socket.close(deliberate ? 4010 : 4000)
    pc?.close()
    closed(reason, deliberate, relayDenied && trial)
  }

  function setRoute(type) {
    if (route || stopped) return
    clearTimeout(timeout)
    clearTimeout(handshake)
    lastDirect = Date.now()
    route = type
    if (type === 'relay') pc?.close()
    connected(peer, type, contact)
    if (type === 'direct') {
      setTimeout(inspectPath, 500)
      statsTimer = setInterval(inspectPath, 15000)
    }
  }

  function select(type) {
    if (!host || route || stopped) return
    signal({ type: 'route', value: type })
    setRoute(type)
  }

  function fallback() {
    if (route || stopped) return
    if (edge && !contact) return close('Pairing failed. Try a new link.', true)
    if (host) select('relay')
    else signal({ type: 'fallback' })
  }

  // Keep signaling on the socket. Use a single ordered data path per pairing.
  function attach(dc) {
    channel = dc
    dc.binaryType = 'arraybuffer'
    dc.onopen = () => {
      if (!host && !route && !stopped) signal({ type: 'open' })
    }
    dc.onclose = () => {
      // Let an intentional WebSocket close arrive before scheduling recovery.
      if (route === 'direct')
        setTimeout(() => close('Connection interrupted.'), 300)
    }
    dc.onmessage = (e) => {
      if (stopped) return
      lastDirect = Date.now()
      if (e.data === '?') {
        if (dc.readyState === 'open') dc.send('!')
        return
      }
      if (e.data === '!') return
      if (!route && !host) setRoute('direct')
      if (route === 'direct') {
        if (
          (typeof e.data === 'string' ? e.data.length : e.data.byteLength) >
          65536
        )
          return close('Unexpected packet size.', true)
        try {
          received(
            typeof e.data === 'string'
              ? JSON.parse(e.data)
              : new Uint8Array(e.data),
          )
        } catch {
          close('Invalid peer data.', true)
        }
      }
    }
  }

  async function negotiate(msg) {
    if (stopped || route) return
    if (!contact && msg.type !== 'hello')
      return close('Invalid handshake.', true)
    switch (msg.type) {
      case 'hello':
        if (contact) return
        if (
          typeof msg.name !== 'string' ||
          !msg.name ||
          msg.name.length > 100 ||
          typeof msg.pub !== 'string' ||
          !/^[0-9a-f]{64}$/.test(msg.pub)
        )
          return close('Invalid device identity.', true)
        const pub = hexToBytes(msg.pub)
        if (!nacl.scalarMult(keys.secretKey, pub).some(Boolean))
          return close('Invalid device key.', true)
        trial ||= msg.trial === true && msg.relay === true
        peer = msg.name
        contact = saved || {
          host,
          secret: bytesToHex(nacl.box.before(pub, keys.secretKey)),
        }
        if (edge) {
          // File frames use a separate key from the invitation. A copy of the
          // original link cannot decrypt a captured relay stream.
          const derive = (direction) =>
            sha256
              .create()
              .update(hexToBytes(contact.secret))
              .update(
                encoder.encode('payload/' + connectionID + '/' + direction),
              )
              .digest()
          outbound = derive(host ? 'host' : 'guest')
          inbound = derive(host ? 'guest' : 'host')
        }
        if (!msg.rtc || !window.RTCPeerConnection || preferRelay || msg.relay)
          return fallback()
        pc = new RTCPeerConnection({ iceServers })
        pc.onicecandidate = (e) => {
          if (e.candidate && !route && !stopped)
            signal({ type: 'ice', candidate: e.candidate })
        }
        pc.ondatachannel = (e) => attach(e.channel)
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed')
            route === 'direct'
              ? close('Transfer interrupted. Pair again.')
              : fallback()
        }
        if (host) {
          timeout = setTimeout(fallback, edge ? 9000 : 5000)
          attach(pc.createDataChannel('files'))
          await pc.setLocalDescription(await pc.createOffer())
          if (!stopped && !route)
            signal({ type: 'sdp', sdp: pc.localDescription })
        }
        break
      case 'sdp':
        await pc.setRemoteDescription(msg.sdp)
        if (!host) {
          await pc.setLocalDescription(await pc.createAnswer())
          if (!stopped && !route)
            signal({ type: 'sdp', sdp: pc.localDescription })
        }
        break
      case 'ice':
        await pc.addIceCandidate(msg.candidate)
        break
      case 'fallback':
        fallback()
        break
      case 'open':
        if (channel.readyState === 'open') select('direct')
        else channel.onopen = () => select('direct')
        break
      case 'route':
        if (!host && ['direct', 'relay'].includes(msg.value))
          setRoute(msg.value)
        break
    }
  }

  if (!edge) socket.onopen = () => socket.send(role + ':' + room)
  socket.onclose = (e) =>
    close(
      e.code === 4011
        ? 'Relay budget exhausted or unavailable. Try a direct connection.'
        : e.code === 4003
          ? 'Connection limit reached.'
          : e.code === 4008
            ? 'Invitation expired'
            : e.code === 4010
              ? 'Device disconnected.'
              : e.code === 4002
                ? 'This link is expired or already in use. Scan a new code.'
                : e.code === 4004
                  ? 'Device disconnected.'
                  : 'Connection lost. Check your Wi-Fi and try again.',
      [4003, 4010, 4011].includes(e.code),
      e.code === 4011,
    )
  let chain = Promise.resolve()
  socket.onmessage = ({ data }) => {
    if (stopped) return
    lastSeen = Date.now()
    if (typeof data === 'string') {
      if (edge && data.startsWith('ice:')) return configure(data)
      if (data === 'paired') {
        handshake = setTimeout(
          () => close('Pairing timed out'),
          edge ? 26000 : 14000,
        )
        pairing()
        signal({
          type: 'hello',
          pub: bytesToHex(keys.publicKey),
          relay: preferRelay,
          trial,
          name: label(),
          rtc: !!window.RTCPeerConnection,
        })
      } else if (data.startsWith('ready:')) ready(data.slice(6) + '/#' + token)
      return
    }
    const packet = new Uint8Array(data)
    if (
      edge &&
      (packet.length < 41 ||
        packet.length > 65536 ||
        packet[0] > 2 ||
        packet[5] !== packet[0] ||
        (packet[0] && !inbound) ||
        new DataView(data).getUint32(1) !== inSeq++)
    )
      return close('Unexpected signaling frame.')
    const plain = nacl.secretbox.open(
      packet.subarray(25),
      packet.subarray(1, 25),
      edge && packet[0] ? inbound : receiveKey,
    )
    if (!plain) return close('Invalid pairing. Try a new code.')
    let msg
    try {
      msg = packet[0] === 1 ? plain : JSON.parse(decoder.decode(plain))
    } catch {
      return close('Invalid signaling message.')
    }
    if (route === 'relay') {
      if (edge && packet[0] === 0) return
      if (edge) credit -= charge(packet.length)
      if (packet[0] === 1 || msg.type === 'data')
        received(packet[0] === 1 ? plain : msg.value)
    } else {
      chain = chain.then(() => negotiate(msg)).catch(fallback)
    }
  }
  return {
    close,
    remaining: () => (edge && route === 'relay' ? credit : Infinity),
    send(message) {
      if (stopped) throw Error('Disconnected')
      const bytes = message instanceof Uint8Array
      if (route === 'direct') {
        if (channel.readyState !== 'open') throw Error('Channel closed')
        channel.send(bytes ? message : JSON.stringify(message))
      } else if (route === 'relay')
        signal(bytes ? message : { type: 'data', value: message })
      else throw Error('Not connected')
    },
  }
}

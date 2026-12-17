import { dial } from './transport.js'
import { bytesToHex } from '@noble/hashes/utils.js'

// Both routes are reliable and ordered. Keep the unacknowledged tail across
// route changes, including control frames (approval, pause, end, etc.).
export function connect({
  invite,
  saved,
  label,
  ready,
  pairing,
  pathChanged,
  connected,
  received,
  closed,
  retrying,
  reset,
}) {
  const run = bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
  const sockets = new Set()
  const timers = new Set()
  const listeners = new Map()
  let active,
    contact,
    peerRun,
    synced = false,
    ended = false,
    channel
  let preferRelay = false
  let manual = false
  let trial = false
  let retriedDirect = false
  let retryDelay = 500
  let rx = 0,
    sent = 0,
    pending = [],
    receiptTimer
  function stop(reason, deliberate = true) {
    if (ended) return
    ended = true
    window.removeEventListener('offline', offline)
    timers.forEach(clearTimeout)
    clearTimeout(receiptTimer)
    for (const wire of sockets)
      wire.close(reason, deliberate && wire === active)
    pending = []
    closed(reason)
  }
  function offline() {
    active?.close('Offline')
  }
  window.addEventListener('offline', offline)

  function confirm(n) {
    if (!Number.isSafeInteger(n) || n > sent || n < sent - pending.length)
      throw Error('Invalid checkpoint')
    pending.splice(0, n - (sent - pending.length))
  }
  function receipt() {
    clearTimeout(receiptTimer)
    receiptTimer = null
    if (synced) {
      try {
        active.send({ wire: 'ack', n: rx })
      } catch {
        active.close('Channel interrupted')
      }
    }
  }
  function read(msg) {
    if (msg.wire === 'sync') {
      if (typeof msg.run !== 'string' || !/^[a-f0-9]{32}$/.test(msg.run))
        throw Error('Invalid session')
      if (synced) throw Error('Unexpected checkpoint')
      if (peerRun && peerRun !== msg.run) {
        // New page, new consent. File checkpoints are negotiated separately.
        rx = sent = 0
        pending = []
        reset()
      }
      manual ||= msg.manual === true
      trial =
        !manual && channel.type === 'relay' && (trial || msg.trial === true)
      peerRun = msg.run
      if (msg.peer === run) confirm(msg.n)
      for (const item of pending) active.send(item)
      retryDelay = 500
      preferRelay = false
      synced = true
      connected(channel.name, channel.type, contact)
      return
    }
    if (!synced) throw Error('Missing checkpoint')
    if (msg.wire === 'ack') return confirm(msg.n)
    rx++
    received(msg)
    if (rx % 16 === 0) receipt()
    else receiptTimer ??= setTimeout(receipt, 90)
  }

  function attempt(record, delay = 0) {
    if (
      ended ||
      active ||
      (record && record !== contact && !saved.includes(record))
    )
      return
    if (delay) {
      const timer = setTimeout(() => {
        timers.delete(timer)
        attempt(record)
      }, delay)
      timers.add(timer)
      return
    }
    const wire = dial({
      saved: record,
      preferRelay,
      trial,
      invite,
      label,
      pathChanged,
      ready(url) {
        if (!active && !ended) ready(url)
      },
      pairing() {
        if (ended || (active && active !== wire)) return wire.close()
        active = wire
        if (!contact) pairing()
        timers.forEach(clearTimeout)
        timers.clear()
        for (const other of sockets) if (other !== wire) other.close()
      },
      connected(name, type, identity) {
        if (ended || active !== wire) return
        channel = { name, type }
        contact = identity
        wire.send({ wire: 'sync', run, peer: peerRun, n: rx, manual, trial })
      },
      received(msg) {
        if (active !== wire || ended) return
        try {
          read(msg)
        } catch {
          stop('Could not synchronize the connection.')
        }
      },
      closed(reason, deliberate, relayDenied) {
        sockets.delete(wire)
        if (record) listeners.delete(record.secret)
        if (ended || (active && active !== wire)) return
        if (!active && reason === 'Invitation expired') return attempt(null)
        if (!active && record) return attempt(record, 3000)
        // A failed automatic trial may retry the direct path once. A second
        // refusal is final, including when WebRTC cannot be established.
        if (relayDenied && !manual && !retriedDirect) {
          retriedDirect = true
          trial = preferRelay = false
          deliberate = false
        }
        if (deliberate || !contact) return stop(reason, false)
        active = null
        synced = false
        retrying()
        attempt(contact, retryDelay)
        retryDelay = Math.min(15000, retryDelay * 2)
      },
    })
    sockets.add(wire)
    if (record) listeners.set(record.secret, wire)
  }
  attempt(null)
  if (!invite) for (const record of saved) attempt(record)
  return {
    close: stop,
    remaining: () => active?.remaining() ?? Infinity,
    automatic: () => !manual,
    changeRoute(automatic = false) {
      if (!synced || !active) return
      if (!automatic) manual = true
      preferRelay = channel.type === 'direct'
      trial = automatic && preferRelay
      active.close('Changing connection')
    },
    forget(secret) {
      const wire = listeners.get(secret)
      if (wire && wire !== active) wire.close()
    },
    send(message) {
      if (ended) return
      if (pending.length >= 1024)
        return stop('Too many unacknowledged messages.')
      pending.push(message)
      sent++
      if (synced) {
        try {
          active.send(message)
        } catch {
          active.close('Channel interrupted')
        }
      }
    },
  }
}

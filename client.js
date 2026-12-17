import { pairLimit } from './cloud/budget.js'
import { Batch, frame, checkpoint, Flow, validOffset } from './protocol.js'
import { destination, cleanExpired } from './storage.js'
import { setupNotes, copy } from './notes.js'
import QRCode from 'qrcode'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { connect } from './session.js'
import { devices } from './devices.js'
import { folder, dropped, chunks } from './folders.js'

const $ = (id) => document.getElementById(id)
const show = (id, value) => ($(id).hidden = !value)
const text = (id, value) => ($(id).textContent = value)
function notice(message = '') {
  text('notice', message)
  show('notice', !!message)
}
function button(label, action, style = '') {
  const el = document.createElement('button')
  el.className = style
  el.textContent = label
  el.onclick = action
  return el
}
function size(n) {
  const power = Math.min(
    4,
    Math.floor(Math.log(Math.max(1, n)) / Math.log(1024)),
  )
  return (
    Number((n / 1024 ** power).toFixed(1)) +
    ' ' +
    ['B', 'KB', 'MB', 'GB', 'TB'][power]
  )
}
function row(name, details) {
  const el = document.createElement('div')
  el.className = 'row'
  el.innerHTML =
    '<svg><use href="#doc"/></svg><div><strong dir="auto"></strong><small></small></div>'
  el.querySelector('strong').textContent = name
  el.querySelector('small').textContent = details
  return el
}

function qr(link) {
  const { modules } = QRCode.create(link, { errorCorrectionLevel: 'H' })
  const n = modules.size
  let path = ''
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if ((x < 7 && y < 7) || (x >= n - 7 && y < 7) || (y >= n - 7 && x < 7))
        continue
      if (modules.get(y, x)) path += 'M' + x + ' ' + y + 'h1v1h-1Z'
    }
  const eyes = [
    [0, 0],
    [n - 7, 0],
    [0, n - 7],
  ]
    .map(
      ([x, y]) =>
        '<g transform="translate(' +
        x +
        ' ' +
        y +
        ')"><rect width="7" height="7" rx="1.4"/><rect x="1" y="1" width="5" height="5" rx=".65" fill="white"/><rect x="2" y="2" width="3" height="3" rx=".4"/></g>',
    )
    .join('')
  $('code').innerHTML =
    '<svg viewBox="0 0 ' +
    n +
    ' ' +
    n +
    '" fill="#211f1e"><path shape-rendering="crispEdges" d="' +
    path +
    '"/>' +
    eyes +
    '</svg><img src="/fox.svg" alt="">'
}

let link,
  session,
  online = false,
  queue = [],
  outgoing,
  incoming,
  selected = [],
  copied
cleanExpired().catch(() => {})
let rtt,
  trialRate = 0,
  triedRelay = false
const hosted = typeof TOSSFOX_EDGE !== 'undefined' && TOSSFOX_EDGE
// Reserve headroom for encrypted headers, acknowledgements and control frames.
// The server remains authoritative, including traffic from the other device.
function fitsRelay(bytes, count, credit) {
  return bytes * 1.04 + count * 8192 <= credit
}
function canRelay() {
  const remaining =
    (outgoing ? outgoing.file.size - outgoing.ack : 0) +
    (incoming ? incoming.file.size - incoming.total : 0) +
    queue.reduce((n, x) => n + x.file.size, 0)
  return fitsRelay(remaining, queue.length + 2, pairLimit)
}
$('changeRoute').onclick = () => {
  $('devices').close()
  if (session.remaining() === Infinity && !canRelay())
    return notice(
      'Too much data left for one relay connection. Stay direct or switch later.',
    )
  session.changeRoute()
}
const invite = location.hash.slice(1)
const receiveNote = setupNotes((msg) => session.send(msg), button)

const identity = devices({
  send: (msg) => session.send(msg),
  notice,
  button,
  forget: (secret) => session.forget(secret),
  disconnect: () => session.close(''),
})
let batch = new Batch(),
  chain = Promise.resolve(),
  epoch = 0
$('folderButton').onclick = () => $('folder').click()
$('folder').onchange = (e) => {
  try {
    add([
      folder(
        Array.from(e.target.files, (input) => ({
          input,
          name: input.webkitRelativePath,
        })),
      ),
    ])
  } catch (error) {
    notice(error.message)
  }
  e.target.value = ''
}
$('guide').onclick = () => $('instructions').showModal()
$('instructions').querySelector('button').onclick = () =>
  $('instructions').close()
$('copy').onclick = async () => {
  if (!(await copy(link))) return prompt('Copy this pairing link', link)
  const span = $('copy').querySelector('span')
  span.textContent = 'Copied!'
  clearTimeout(copied)
  copied = setTimeout(() => (span.textContent = 'Copy link'), 1800)
}
window.addEventListener('paste', (e) => {
  if (document.querySelector('dialog[open]') || $('zone').hidden) return
  if (e.clipboardData?.files.length) add(e.clipboardData.files)
})
$('start').onclick = $('add').onclick = () => $('picker').click()
$('picker').onchange = (e) => {
  add(e.target.files)
  e.target.value = ''
}
function add(files) {
  if (outgoing) return
  selected.push(...files)
  render()
}
for (const type of ['dragover', 'dragleave', 'drop'])
  window.addEventListener(type, (e) => {
    e.preventDefault()
    $('zone').classList.toggle('drag', type === 'dragover')
    if (type === 'drop' && !$('zone').hidden)
      dropped(e.dataTransfer)
        .then(add)
        .catch((err) => notice(err.message))
  })
function render() {
  const n = selected.length
  show('start', !n)
  show('compose', online && !n)
  show('folderButton', !n && 'webkitdirectory' in $('folder'))
  show('queue', n)
  text('count', n === 1 ? '1 file' : n + ' files')
  $('files').replaceChildren(
    ...selected.map((file, i) => {
      const r = row(
        file.name,
        (file.count ? file.count + ' files · ' : '') + size(file.size),
      )
      if (!outgoing) {
        const remove = button(
          '',
          () => {
            selected.splice(i, 1)
            render()
          },
          'bare',
        )
        remove.innerHTML = '<svg><use href="#x"/></svg>'
        remove.setAttribute('aria-label', 'Remove ' + file.name)
        r.append(remove)
      }
      return r
    }),
  )
  show('add', !outgoing)
  $('send').disabled = !online || !!outgoing
  text(
    'send',
    !online
      ? 'Waiting for pairing…'
      : outgoing
        ? 'Sending…'
        : n === 1
          ? 'Send file'
          : 'Send files',
  )
}

function panel(file, description) {
  const el = document.createElement('div')
  el.className = 'item'
  const info = row(file.name, description)
  const status = info.querySelector('small')
  const actions = document.createElement('div')
  const bar = document.createElement('progress')
  bar.hidden = true
  bar.max = file.size || 1
  el.append(info, bar, actions)
  $('transfers').prepend(el)
  $('transfers').scrollTop = 0
  let since = performance.now(),
    baseline = 0,
    speed = 0,
    lastPaint = 0,
    resumedUntil = 0,
    paused = false
  return {
    actions,
    status(message) {
      status.textContent = message
    },
    resume(n, verb) {
      since = performance.now()
      baseline = n
      speed = lastPaint = 0
      resumedUntil = n ? since + 2000 : 0
      this.progress(n, verb)
    },
    changing() {
      speed = 0
      since = performance.now()
      baseline = bar.value
    },
    pause(value, n) {
      paused = value
      since = performance.now()
      baseline = n
      speed = 0
      if (value)
        status.textContent = 'Paused · ' + size(n) + ' of ' + size(file.size)
    },
    progress(n, verb) {
      if (paused) return
      const now = performance.now()
      if (n && n < file.size && now - lastPaint < 90) return
      lastPaint = now
      bar.hidden = false
      bar.value = n
      if (n === 0) {
        since = now
        baseline = 0
      }
      if (now - since >= 500) {
        const sample = ((n - baseline) * 1000) / (now - since)
        speed = speed ? speed * 0.6 + sample * 0.4 : sample
        baseline = n
        since = now
      }
      const seconds = Math.ceil((file.size - n) / speed)
      const eta =
        seconds > 60 ? Math.ceil(seconds / 60) + ' min' : seconds + 's'
      status.textContent =
        (now < resumedUntil ? 'Resumed' : verb) +
        ' · ' +
        Math.floor((n / (file.size || 1)) * 100) +
        '%' +
        (speed && seconds > 0
          ? ' · ' + size(speed) + '/s · ' + eta + ' left'
          : '')
    },
    finish(message, url) {
      bar.hidden = true
      status.textContent = message + ' · ' + size(file.size)
      actions.replaceChildren()
      let releaseAfter = 0
      if (url) {
        const a = document.createElement('a')
        a.className = 'save'
        a.download = file.name
        a.href = url
        a.textContent = 'Save file'
        // Safari may still be opening the blob after the user taps Save.
        a.addEventListener('click', () => {
          releaseAfter = performance.now() + 60000
        })
        actions.append(a)
      }
      const dismiss = button(
        'Dismiss',
        () => {
          if (url) {
            const delay = releaseAfter - performance.now()
            if (delay > 0) setTimeout(() => URL.revokeObjectURL(url), delay)
            else URL.revokeObjectURL(url)
          }
          el.remove()
        },
        'bare',
      )
      actions.append(dismiss)
    },
  }
}

$('send').onclick = () => {
  if (
    !fitsRelay(
      selected.reduce((sum, file) => sum + file.size, 0),
      selected.length,
      session.remaining(),
    )
  )
    return notice(
      'This selection exceeds the available relay allowance. Choose fewer files or retry direct in Devices.',
    )
  notice()
  queue = selected.map((file) => ({
    file,
    id: bytesToHex(crypto.getRandomValues(new Uint8Array(12))),
  }))
  if (queue.length > 1 && queue.length <= 4096) {
    const manifest = queue.map(({ file, id }) => ({
      name: file.name,
      size: file.size,
      id,
    }))
    if (
      new TextEncoder().encode(JSON.stringify(manifest)).length <=
      512 * 1024
    ) {
      for (let i = 0; i < manifest.length; i += 16)
        session.send({
          kind: 'manifest',
          items: manifest.slice(i, i + 16),
          first: i === 0,
        })
    }
  }
  next()
}
function next() {
  trialRate = 0
  outgoing = null
  keepAwake()
  if (queue.length) {
    const { file, id } = queue.shift()
    outgoing = { file, id, ui: panel(file, 'Waiting for approval…'), ack: 0 }
    sendOffer(outgoing)
  }
  render()
}
async function sendOffer(job) {
  const { file, id } = job
  let key
  if (file.size > checkpoint) {
    // A lookup hint only. The receiver never sends saved bytes or a digest.
    // Verify the entire prefix before skipping even a single frame.
    try {
      const hash = sha256
        .create()
        .update(
          new TextEncoder().encode(JSON.stringify([file.name, file.size])),
        )
      for await (const bytes of chunks(file)) {
        key = bytesToHex(hash.update(bytes).digest())
        break
      }
    } catch {
      if (outgoing === job)
        session.close('Unable to read the file. Pair again to retry.')
      return
    }
  }
  if (outgoing !== job) return
  job.key = key
  session.send({ kind: 'offer', id, name: file.name, size: file.size, key })
}

async function transmit(job, resume) {
  const { file, id, ui } = job
  const hash = sha256.create()
  if (resume) ui.status('Checking saved progress…')
  else ui.resume(0, 'Sending')
  const toggle = button('Pause', () => {
    job.paused = !job.paused
    job.flow = new Flow(job.ack, performance.now())
    toggle.textContent = job.paused ? 'Resume' : 'Pause'
    ui.pause(job.paused, job.ack)
    session.send({ kind: 'pause', id, paused: job.paused })
    if (!job.paused) {
      ui.progress(job.ack, 'Sending')
      job.wake?.()
    }
  })
  ui.actions.replaceChildren(
    toggle,
    button('Cancel', () => cancel(job), 'bare'),
  )
  toggle.hidden = !!resume
  job.sent = 0
  job.flow = new Flow(0, performance.now())
  let offset = 0
  for await (const bytes of chunks(file)) {
    // Yield between blocks so large relayed sends leave time for input and paint.
    if (offset && !document.hidden)
      await new Promise((resolve) => setTimeout(resolve, 0))
    if (outgoing !== job) return
    if (!bytes.length) throw Error('Read failed')
    hash.update(bytes)
    if (offset < resume) {
      offset += bytes.length
      if (offset > resume) throw Error('Unaligned checkpoint')
      if (offset === resume) {
        job.checking = true
        session.send({
          kind: 'prefix',
          id,
          digest: bytesToHex(hash.clone().digest()),
        })
        while (job.checking && outgoing === job)
          await new Promise((resolve) => (job.wake = resolve))
        if (outgoing !== job) return
        if (!job.matched) return transmit(job, 0)
        job.sent = job.ack = offset
        job.flow = new Flow(offset, performance.now())
        toggle.hidden = false
        ui.resume(offset, 'Sending')
      }
      continue
    }
    for (let start = 0; start < bytes.length; start += frame) {
      while (
        (job.paused || offset - job.ack >= job.flow.window) &&
        outgoing === job
      )
        await new Promise((resolve) => (job.wake = resolve))
      if (outgoing !== job) return
      const packet = bytes.subarray(start, start + frame)
      session.send(packet)
      offset += packet.length
      job.sent = offset
    }
  }
  if (outgoing !== job) return
  if (offset !== file.size) throw Error('Incomplete source')
  ui.actions.replaceChildren()
  job.finished = true
  session.send({ kind: 'end', id, digest: bytesToHex(hash.digest()) })
}

function cancel(job, failed = false) {
  if (outgoing !== job) return
  // A cancel frame follows all in-flight bytes on the ordered channel.
  session.send({ kind: 'cancel', id: job.id })
  job.wake?.()
  job.ui.finish(failed ? 'Couldn’t save on receiver' : 'Canceled')
  selected.shift()
  next()
}
function stopReceiving(job, failed = false) {
  if (incoming !== job || job.stopping) return
  job.stopping = true
  job.parts = []
  job.sink?.abort().catch(() => {})
  job.ui.finish(failed ? 'Storage unavailable or full' : 'Canceled')
  session.send({ kind: 'stop', id: job.file.id, failed })
}

function offer(file) {
  if (incoming) throw Error('Busy')
  batch.begin(file)
  notice()
  file.name =
    file.name
      .replace(/[\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
      .slice(0, 255) || 'file'
  const ui = panel(file, 'Incoming · ' + size(file.size))
  const job = (incoming = {
    file,
    ui,
    total: 0,
    parts: [],
    hash: sha256.create(),
  })
  function decline(reason) {
    ui.finish(reason)
    incoming = null
    session.send({
      kind: 'decline',
      id: file.id,
      failed: reason === 'Storage unavailable or full',
    })
  }
  const acceptOne = async () => {
    ui.actions.replaceChildren()
    try {
      const key =
        typeof file.key === 'string' &&
        /^[0-9a-f]{64}$/.test(file.key) &&
        file.size > checkpoint
          ? file.key
          : undefined
      job.sink = await destination(file, batch.approved, key)
      if (incoming !== job) return job.sink.abort(true).catch(() => {})
      ui.actions.append(button('Cancel', () => stopReceiving(job)))
      job.accepted = true
      keepAwake()
      if (job.sink.offset) {
        ui.status('Checking saved progress…')
        try {
          if (!validOffset(job.sink.offset, file.size))
            throw Error('Bad checkpoint')
          await job.sink.restore(job.hash)
          job.checking = true
        } catch {
          if (incoming !== job || job.stopping) return
          await job.sink.restart()
          job.hash = sha256.create()
        }
      }
    } catch (error) {
      if (incoming === job && !job.stopping) {
        await job.sink?.abort().catch(() => {})
        if (incoming !== job) return
        decline(
          error.name === 'AbortError'
            ? 'Save canceled'
            : 'Storage unavailable or full',
        )
      }
      return
    }
    if (incoming !== job || job.stopping) return
    job.ready = !job.checking
    if (job.ready) ui.progress(0, 'Receiving')
    session.send({
      kind: 'accept',
      id: file.id,
      offset: job.checking ? job.sink.offset : 0,
    })
  }
  // Browser save pickers require a fresh click for each file. Use the
  // temporary storage path for a pre-approved batch instead.
  if (batch.approved) return acceptOne()
  if (batch.items.length) {
    const details = document.createElement('details')
    const summary = document.createElement('summary')
    summary.textContent =
      batch.items.length +
      1 +
      ' files · ' +
      size(batch.items.reduce((n, f) => n + f.size, file.size))
    details.append(summary)
    for (const extra of batch.items) {
      const line = document.createElement('div')
      line.textContent =
        extra.name.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_') +
        ' · ' +
        size(extra.size)
      details.append(line)
    }
    ui.actions.append(
      details,
      button(
        'Accept all',
        () => {
          batch.approved = true
          acceptOne()
        },
        'primary',
      ),
    )
  }
  ui.actions.append(
    button('Accept', acceptOne, batch.items.length ? '' : 'primary'),
    button('Decline', () => decline('Declined'), 'bare'),
  )
}
async function handle(msg) {
  const job = incoming
  if (msg instanceof Uint8Array) {
    if (job?.stopping) return
    if (
      !job?.ready ||
      !msg.length ||
      msg.length !== Math.min(frame, job.file.size - job.total)
    )
      throw Error()
    job.hash.update(msg)
    job.parts.push(msg)
    if (
      job.parts.length === checkpoint / frame ||
      job.total + msg.length === job.file.size
    ) {
      try {
        await job.sink.write(new Blob(job.parts))
      } catch {
        return stopReceiving(job, true)
      }
      job.parts = []
    }
    if (job !== incoming || job.stopping) return
    job.total += msg.length
    if (
      [frame, frame * 4].includes(job.total) ||
      job.total % (frame * 8) === 0 ||
      job.total === job.file.size
    ) {
      job.ui.progress(job.total, 'Receiving')
      session.send({ kind: 'ack', id: job.file.id, total: job.total })
    }
    return
  }
  if (msg.kind === 'prefix') {
    if (job?.stopping) return
    if (!job?.checking || msg.id !== job.file.id)
      throw Error('Unexpected proof')
    job.checking = false
    const matched = bytesToHex(job.hash.clone().digest()) === msg.digest
    if (matched) job.total = job.sink.offset
    else {
      job.hash = sha256.create()
      await job.sink.restart()
      if (incoming !== job || job.stopping) return
    }
    job.ready = true
    job.ui.resume(job.total, 'Receiving')
    session.send({ kind: 'checked', id: msg.id, matched })
    return
  }
  if (msg.kind === 'manifest') {
    if (incoming) throw Error('Busy')
    return batch.append(msg)
  }
  if (msg.kind === 'offer') return offer(msg)
  if (msg.kind === 'note') return receiveNote(msg.value)
  if (
    msg.kind === 'pause' &&
    job?.ready &&
    !job.stopping &&
    msg.id === job.file.id
  ) {
    job.ui.pause(msg.paused, job.total)
    if (!msg.paused) job.ui.progress(job.total, 'Receiving')
    return
  }
  if (msg.kind === 'cancel') {
    if (job && msg.id === job.file.id) {
      incoming = null
      keepAwake()
      if (!job.stopping) {
        job.ui.finish('Canceled')
        await job.sink?.abort().catch(() => {})
      }
    }
    return
  }
  if (msg.kind === 'end') {
    if (job?.stopping) return
    if (
      !job?.ready ||
      msg.id !== job.file.id ||
      job.total !== job.file.size ||
      bytesToHex(job.hash.digest()) !== msg.digest
    )
      throw Error()
    job.ui.actions.replaceChildren()
    job.ui.status('Preparing file…')
    let url
    try {
      url = await job.sink.finish()
    } catch {
      return stopReceiving(job, true)
    }
    if (job !== incoming) {
      if (url) URL.revokeObjectURL(url)
      return
    }
    job.ui.finish(url ? 'Received' : 'Saved', url)
    incoming = null
    keepAwake()
    session.send({ kind: 'done', id: msg.id })
    return
  }
  if (!outgoing || outgoing.id !== msg.id) return
  const tx = outgoing
  if (msg.kind === 'stop') return cancel(tx, msg.failed)
  if (msg.kind === 'accept' && !tx.started) {
    const offset = msg.offset ?? 0
    if (offset !== 0 && (!tx.key || !validOffset(offset, tx.file.size)))
      throw Error('Invalid checkpoint')
    tx.started = true
    keepAwake()
    transmit(tx, offset).catch(() => {
      if (tx === outgoing)
        session.close('Unable to read the file. Pair again to retry.')
    })
  } else if (msg.kind === 'checked' && tx.checking) {
    tx.matched = msg.matched === true
    tx.checking = false
    tx.wake?.()
  } else if (msg.kind === 'ack') {
    if (
      !tx.started ||
      !Number.isSafeInteger(msg.total) ||
      msg.total <= tx.ack ||
      msg.total > tx.sent
    )
      throw Error('Invalid acknowledgement')
    tx.ack = msg.total
    if (online && !tx.paused) {
      tx.flow.update(tx.ack, performance.now(), rtt)
      const direct = session.remaining() === Infinity
      if (
        hosted &&
        !incoming &&
        !tx.finished &&
        session.automatic() &&
        (direct ? !triedRelay && canRelay() : trialRate > 0) &&
        tx.flow.shouldSwitch(tx.file.size - tx.ack, trialRate)
      ) {
        triedRelay = true
        trialRate = direct ? tx.flow.rate : 0
        session.changeRoute(true)
      }
    }
    tx.ui.progress(msg.total, 'Sending')
    tx.wake?.()
  } else if (msg.kind === 'done' || msg.kind === 'decline') {
    if (msg.kind === 'done' && (!tx.finished || tx.ack !== tx.file.size))
      throw Error('Invalid completion')
    if (msg.kind === 'decline' && tx.started) throw Error('Unexpected decline')
    tx.ui.finish(
      msg.kind === 'done'
        ? 'Delivered'
        : msg.failed
          ? 'Couldn’t save on receiver'
          : 'Not accepted',
    )
    selected.shift()
    next()
  }
}

function waiting(message, retry = false) {
  for (const id of ['zone', 'pair', 'peer']) show(id, false)
  show('waiting', true)
  text('message', message)
  show('again', retry)
}
function interrupt() {
  epoch++
  incoming?.sink?.abort(true).catch(() => {})
  incoming?.ui.finish('Interrupted')
  outgoing?.ui.finish('Interrupted')
  outgoing?.wake?.()
  incoming = outgoing = null
  keepAwake()
  queue = []
  batch = new Batch()
  identity.reset()
}
function open(token) {
  let backlog = 0,
    controlCount = 0,
    period = Date.now()
  const current = (session = connect({
    invite: token,
    saved: identity.saved,
    pathChanged(path, latency, protocol) {
      rtt = latency
      text(
        'latency',
        [
          Number.isFinite(rtt) ? Math.round(rtt * 1000) + ' ms round trip' : '',
          protocol?.toUpperCase(),
        ]
          .filter(Boolean)
          .join(' · '),
      )
      text('path', path)
      $('name').title =
        path === 'Direct WebRTC' ? 'Direct WebRTC connection' : path
    },
    label: identity.label,
    retrying() {
      outgoing?.ui.changing()
      incoming?.ui.changing()
      online = false
      keepAwake()
      show('connection', false)
      identity.offline()
      $('peer').classList.add('offline')
      text('name', 'Reconnecting…')
      $('editor').close()
      render()
    },
    reset() {
      if (incoming || outgoing)
        notice(
          outgoing
            ? 'Reconnected. Send the same file again to resume.'
            : 'Reconnected. Accept the same file again to resume.',
        )
      interrupt()
    },
    ready(url) {
      link = url
      qr(url)
      $('copy').disabled = false
      show('waiting', false)
      show('zone', true)
      show('pair', true)
      show('peer', false)
      render()
    },
    pairing() {
      notice()
      waiting('Connecting…')
    },
    connected(name, type, record) {
      rtt = undefined
      if (type === 'direct') trialRate = 0
      if (outgoing?.started)
        outgoing.flow = new Flow(outgoing.ack, performance.now())
      if (location.hash) history.replaceState(null, '', '/')
      $('peer').classList.remove('offline')
      identity.connected(name, record)
      show('connection', true)
      text(
        'path',
        type === 'direct'
          ? 'WebRTC'
          : hosted
            ? 'Encrypted web relay'
            : 'Encrypted local relay',
      )
      text('latency', '')
      show('changeRoute', hosted)
      show('routeHelp', hosted)
      text(
        'routeHelp',
        type === 'direct'
          ? 'TossFox can try the relay automatically on slow transfers. Relay limit: 1 GiB per connection including overhead.'
          : 'Up to 1 GiB per connection, including overhead. Shared daily and monthly limits apply.',
      )
      text(
        'changeRoute',
        type === 'direct' ? 'Try encrypted relay' : 'Retry direct connection',
      )
      const hash = sha256
        .create()
        .update(hexToBytes(record.secret))
        .update(new TextEncoder().encode('TossFox verification'))
        .digest()
      text(
        'verification',
        String(new DataView(hash.buffer).getUint32(0) % 1000000).padStart(
          6,
          '0',
        ),
      )
      online = true
      keepAwake()
      show('waiting', false)
      show('zone', true)
      show('peer', true)

      $('name').title =
        type === 'direct'
          ? typeof TOSSFOX_EDGE !== 'undefined' && TOSSFOX_EDGE
            ? 'WebRTC connection'
            : 'Direct WebRTC connection'
          : hosted
            ? 'Encrypted web relay'
            : 'Encrypted local relay'
      render()
    },
    received(msg) {
      if (Date.now() - period > 10000) {
        period = Date.now()
        controlCount = 0
      }
      if (
        !(msg instanceof Uint8Array) &&
        !['ack', 'manifest'].includes(msg?.kind) &&
        ++controlCount > 600
      )
        throw Error('Message rate')
      if (
        !(msg instanceof Uint8Array) &&
        (!msg || typeof msg.kind !== 'string')
      )
        throw Error('Invalid message')

      if (['rename', 'remember', 'answer', 'forget'].includes(msg.kind))
        return identity.handle(msg)
      if (++backlog > 1024) throw Error('Queue full')
      const generation = epoch
      chain = chain
        .then(() => {
          if (session === current && generation === epoch) return handle(msg)
        })
        .finally(() => backlog--)
        .catch(() =>
          current.close(
            'Couldn’t verify or save the file. Pair again to retry.',
          ),
        )
    },
    closed(reason) {
      const wasOnline = online
      online = false
      $('editor').close()
      $('draft').value = ''
      $('submitNote').disabled = true
      interrupt()
      show('connection', false)
      identity.offline(true)
      if (!$('peer').hidden && $('transfers').childElementCount) {
        render()
        text('name', 'Disconnected')
        $('peer').classList.add('offline')
        text('disconnect', 'New pairing')
        $('disconnect').onclick = restart
        notice(reason)
      } else if (
        !token &&
        (wasOnline || reason === 'Device disconnected.') &&
        !identity.saved.length
      ) {
        notice(reason)
        open()
      } else waiting(reason || 'Disconnected', true)
    },
  }))
}
function restart() {
  history.replaceState(null, '', '/')
  location.reload()
}
$('again').onclick = restart
$('disconnect').onclick = () => session.close('')
if (invite) waiting('Connecting…')
if (invite && !/^[a-f0-9]{32}$/.test(invite))
  waiting('Invalid pairing link', true)
else open(invite)

// Request a screen wake lock only during an accepted transfer.
let lock,
  requesting = false
async function keepAwake() {
  if (!navigator.wakeLock) return
  const busy = online && (incoming?.accepted || outgoing?.started)
  if (!busy || document.hidden) {
    await lock?.release().catch(() => {})
    return
  }
  if (lock || requesting) return
  requesting = true
  try {
    lock = await navigator.wakeLock.request('screen')
    lock.addEventListener(
      'release',
      () => {
        lock = null
      },
      { once: true },
    )
    if (!online || !(incoming?.accepted || outgoing?.started))
      await lock.release()
  } catch {
  } finally {
    requesting = false
  }
}
document.addEventListener('visibilitychange', keepAwake)

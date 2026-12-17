export const frame = 16 * 1024
const idPattern = /^[0-9a-f]{24}$/
export function validFile(f) {
  return (
    f &&
    typeof f.name === 'string' &&
    f.name.length > 0 &&
    f.name.length <= 300 &&
    Number.isSafeInteger(f.size) &&
    f.size >= 0 &&
    typeof f.id === 'string' &&
    idPattern.test(f.id)
  )
}

// A new manifest requires new consent. Once offers start, no sender may
// append more entries to the list the recipient already reviewed.
export class Batch {
  items = []
  approved = false
  building = false
  bytes = 0
  append(msg) {
    if (
      !Array.isArray(msg.items) ||
      !msg.items.length ||
      msg.items.length > 16 ||
      !msg.items.every(validFile)
    )
      throw Error('Invalid batch')
    if (msg.first === true) {
      this.items = []
      this.approved = false
      this.building = true
      this.bytes = 0
    }
    if (!this.building) throw Error('Manifest already sealed')
    this.bytes += new TextEncoder().encode(JSON.stringify(msg.items)).length
    if (this.items.length + msg.items.length > 4096 || this.bytes > 524544)
      throw Error('Oversized batch')
    this.items.push(...msg.items)
  }
  begin(file) {
    if (!validFile(file)) throw Error('Invalid offer')
    this.building = false
    const expected = this.items.shift()
    if (
      !expected ||
      expected.name !== file.name ||
      expected.size !== file.size ||
      expected.id !== file.id
    ) {
      this.approved = false
      this.items = []
    }
  }
}

// Grow only after observing acknowledgements. Bound queueing on slow paths.
// Round to an acknowledgement boundary so a partial window can't deadlock.
export function windowBytes(bytesPerSecond) {
  const unit = 128 * 1024
  return (
    Math.max(4, Math.min(32, Math.ceil((bytesPerSecond * 0.65) / unit))) * unit
  )
}

export const checkpoint = 512 * 1024
export function validOffset(n, size) {
  return (
    Number.isSafeInteger(n) &&
    n > 0 &&
    n <= size &&
    (n === size || n % checkpoint === 0)
  )
}

// Measure delivered bytes, excluding time paused, verifying or reconnecting.
// Only the sender initiates a trial. Give a new route time to warm up and
// require a meaningful improvement to keep using the shared relay.
export class Flow {
  constructor(offset, now) {
    this.base = offset
    this.start = this.sample = now
    this.window = windowBytes(0)
    this.rate = 0
    this.slowSince = null
  }
  update(total, now, rtt) {
    const elapsed = now - this.sample
    if (elapsed < 250) return
    const speed = ((total - this.base) * 1000) / elapsed
    this.rate = this.rate ? 0.65 * this.rate + 0.35 * speed : speed
    // Allow extra data in flight on long paths. Probe upward on new highs,
    // but avoid letting one burst fill the entire send queue.
    const target = windowBytes(
      Math.max(this.rate, speed) *
        (Number.isFinite(rtt) ? Math.min(2, 1 + rtt * 2) : 1),
    )
    this.window = Math.min(target, this.window * 2)
    this.sample = now
    this.base = total
    if (this.rate >= 256 * 1024 || speed >= 320 * 1024) this.slowSince = null
    else this.slowSince ??= now
  }
  shouldSwitch(left, trialRate = 0) {
    if (!this.rate || left < 15 * this.rate || this.sample - this.start < 8000)
      return false
    if (trialRate) return this.rate < trialRate * 1.15
    return this.slowSince !== null && this.sample - this.slowSince >= 6000
  }
}

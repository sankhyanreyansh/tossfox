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

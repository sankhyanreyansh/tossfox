import test from 'node:test'
import assert from 'node:assert/strict'
import { reserve, block, charge, pairLimit } from './budget.js'
import {
  Batch,
  windowBytes,
  Flow,
  validOffset,
  checkpoint,
} from '../protocol.js'
function memory() {
  const db = new Map()
  return {
    get: (k) => structuredClone(db.get(k)),
    put: (k, v) => db.set(k, structuredClone(v)),
  }
}
const day = 86400000,
  start = Date.UTC(2026, 11, 1)
test('relay accounting charges small frames, rejects malformed frames and stops at UTC boundaries', () => {
  const db = memory()
  assert.equal(charge(41), 1024)
  assert.equal(charge(65536), 65536)
  for (const n of [40, -1, 65537, NaN, 1.5]) assert.throws(() => charge(n))
  assert.equal(pairLimit, 2 ** 30)
  for (let d = 0; d <= 12; d++) {
    const today = start + d * day
    for (let i = 0; i < ((d === 12 ? 4 : 8) * 2 ** 30) / block; i++)
      assert.ok(reserve(db, 'relay', today))
    assert.equal(reserve(db, 'relay', today + day - 1), false)
  }
  assert.equal(reserve(db, 'relay', start + 14 * day), false)
  assert.equal(reserve(db, 'relay', start + 31 * day), true)
  assert.equal(reserve(db, 'other', start), false)
})
test('optional TURN issuance quota is independent and has daily and monthly bounds', () => {
  const db = memory()
  for (let n = 0; n < 150; n++) {
    const t = start + Math.floor(n / 20) * day
    assert.ok(reserve(db, 'turn', t))
    if (n % 20 === 19) assert.equal(reserve(db, 'turn', t), false)
  }
  assert.equal(reserve(db, 'turn', start + 9 * day), false)
  assert.ok(reserve(db, 'relay', start + 9 * day))
  assert.ok(reserve(db, 'turn', start + 31 * day))
})
test('approval covers only the sealed list in order', () => {
  const b = new Batch(),
    file = { name: 'a', size: 1, id: 'a'.repeat(24) },
    second = { ...file, id: 'b'.repeat(24) }
  b.append({ items: [file], first: true })
  b.append({ items: [second] })
  b.begin(file)
  b.approved = true
  assert.throws(() => b.append({ items: [file] }))
  b.begin(second)
  assert.ok(b.approved)
  b.begin(second)
  assert.equal(b.approved, false)
  for (const change of [{ name: 'b' }, { size: 2 }, { id: file.id }]) {
    b.append({ items: [file, second], first: true })
    b.begin(file)
    b.approved = true
    b.begin({ ...second, ...change })
    assert.equal(b.approved, false)
  }
  assert.throws(() => b.begin({ ...file, size: -1 }))
  assert.throws(() => b.append({ first: true, items: Array(17).fill(file) }))
})
test('sender window is bounded and aligned to acknowledgements', () => {
  assert.equal(windowBytes(0), 512 * 1024)
  assert.equal(windowBytes(1234567) % (128 * 1024), 0)
  assert.equal(windowBytes(1e9), 4 * 1024 ** 2)
})
test('checkpoints must be aligned, bounded or exactly at EOF', () => {
  const size = 2 * checkpoint + 7
  for (const n of [0, -1, Infinity, NaN, '524288', checkpoint - 1, size + 1])
    assert.equal(validOffset(n, size), false)
  for (const n of [checkpoint, 2 * checkpoint, size])
    assert.ok(validOffset(n, size))
})

test('automatic route trial requires sustained slow delivery, enough work and a warm route', () => {
  const flow = new Flow(0, 0)
  const rate = 180 * 1024
  for (let i = 1; i <= 7; i++) {
    flow.update(rate * i, i * 1000)
    assert.equal(flow.shouldSwitch(rate * 30), false)
  }
  flow.update(rate * 8, 8000)
  assert.equal(flow.shouldSwitch(rate * 10), false)
  assert.equal(flow.shouldSwitch(rate * 30), true)
  assert.equal(flow.shouldSwitch(rate * 30, rate), true)
  assert.equal(flow.shouldSwitch(rate * 30, rate / 2), false)
  flow.update(rate * 12, 9000)
  assert.equal(flow.shouldSwitch(rate * 30), false)
  const fresh = new Flow(rate * 12, 40000)
  fresh.update(rate * 13, 41000)
  assert.equal(fresh.shouldSwitch(rate * 30), false)
})

test('long latency grows the window without exceeding the pending queue bound', () => {
  const fast = new Flow(0, 0),
    distant = new Flow(0, 0)
  for (let i = 1; i <= 10; i++) {
    fast.update(i * 1048576, 1000 * i, 0)
    distant.update(i * 1048576, 1000 * i, 0.3)
  }
  assert.ok(distant.window > fast.window)
  distant.update(1e9, 11000, 1)
  assert.ok(distant.window <= 4 * 1048576)
})
